import { DatabaseSync } from 'node:sqlite'
import { scheduleNotice } from './notifications.mjs'

export const dateAt = (n = 0) =>
  new Date(Date.now() + 5 * 3600000 + n * 86400000).toISOString().slice(0, 10)

export const kinds = ['Лекция', 'Практика', 'Лабораторная']
export function openDatabase(file) {
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT NOT NULL UNIQUE,name TEXT NOT NULL,password TEXT NOT NULL,recovery TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS schools(id INTEGER PRIMARY KEY,name TEXT NOT NULL,city TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users, school INTEGER REFERENCES schools,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS cohorts(school INTEGER REFERENCES schools,name TEXT NOT NULL,PRIMARY KEY(school,name));
 CREATE TABLE IF NOT EXISTS members(id INTEGER PRIMARY KEY,school INTEGER NOT NULL REFERENCES schools,user INTEGER REFERENCES users,role TEXT NOT NULL CHECK(role IN ('teacher','student','admin')),name TEXT NOT NULL,cohort TEXT,active INTEGER NOT NULL DEFAULT 1, UNIQUE(school,user), FOREIGN KEY(school,cohort) REFERENCES cohorts);
 CREATE UNIQUE INDEX IF NOT EXISTS teacher_names ON members(school,name) WHERE role='teacher';
 CREATE TABLE IF NOT EXISTS invites(member INTEGER PRIMARY KEY REFERENCES members,hash TEXT UNIQUE NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS lessons(id INTEGER PRIMARY KEY,cohort TEXT NOT NULL,day TEXT,start TEXT,end TEXT,subject TEXT,teacher TEXT NOT NULL,room TEXT,kind TEXT,school INTEGER NOT NULL REFERENCES schools,FOREIGN KEY(school,cohort) REFERENCES cohorts);
 CREATE INDEX IF NOT EXISTS timetable ON lessons(school,cohort,day,start);
 CREATE TABLE IF NOT EXISTS marks(lesson INTEGER REFERENCES lessons,student INTEGER REFERENCES members,grade INTEGER,presence TEXT,PRIMARY KEY(lesson,student));`)
  db.exec(`
 CREATE TABLE IF NOT EXISTS homework(
   id INTEGER PRIMARY KEY,school INTEGER NOT NULL REFERENCES schools,cohort TEXT NOT NULL,
   teacher INTEGER NOT NULL REFERENCES members,subject TEXT NOT NULL,lesson INTEGER REFERENCES lessons ON DELETE SET NULL,
   title TEXT NOT NULL,description TEXT NOT NULL,due INTEGER NOT NULL,updated INTEGER NOT NULL,
   closed INTEGER NOT NULL DEFAULT 0,version INTEGER NOT NULL DEFAULT 1,
   FOREIGN KEY(school,cohort) REFERENCES cohorts);
 CREATE INDEX IF NOT EXISTS assignments_by_group ON homework(school,cohort,due);
 CREATE TABLE IF NOT EXISTS work(
   id INTEGER PRIMARY KEY,task INTEGER NOT NULL REFERENCES homework,student INTEGER NOT NULL REFERENCES members,
   answer TEXT NOT NULL,submitted INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'submitted',
   feedback TEXT,grade INTEGER CHECK(grade BETWEEN 0 AND 100),reviewed INTEGER);
 CREATE INDEX IF NOT EXISTS submissions ON work(task,student,id DESC);
 CREATE VIEW IF NOT EXISTS latest_work AS SELECT w.* FROM work w
   WHERE NOT EXISTS(SELECT 1 FROM work n WHERE n.task=w.task AND n.student=w.student AND n.id>w.id);
 CREATE TABLE IF NOT EXISTS attachments(
   id INTEGER PRIMARY KEY,task INTEGER NOT NULL REFERENCES homework,work INTEGER UNIQUE REFERENCES work,
   name TEXT NOT NULL,content BLOB NOT NULL);
 CREATE UNIQUE INDEX IF NOT EXISTS assignment_file ON attachments(task) WHERE work IS NULL;
 CREATE TABLE IF NOT EXISTS notices(
   id INTEGER PRIMARY KEY,member INTEGER NOT NULL REFERENCES members,kind TEXT NOT NULL,
   title TEXT NOT NULL,message TEXT NOT NULL,cohort TEXT NOT NULL,task INTEGER REFERENCES homework,
   created INTEGER NOT NULL,seen INTEGER NOT NULL DEFAULT 0,dedupe TEXT,day TEXT,student INTEGER REFERENCES members,UNIQUE(member,dedupe));
 CREATE INDEX IF NOT EXISTS inbox ON notices(member,id DESC);
 CREATE INDEX IF NOT EXISTS unread ON notices(member) WHERE seen=0;`)
  return db
}
export function transaction(db, operation) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = operation()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
export function directory(db, school) {
  const groups = db
    .prepare('SELECT name FROM cohorts WHERE school=? ORDER BY name')
    .all(school)
    .map((g) => g.name)
  const instructors = db
    .prepare(
      "SELECT name FROM members WHERE school=? AND role='teacher' AND active=1 ORDER BY name",
    )
    .all(school)
    .map((t) => t.name)
  return { groups, instructors }
}
export function requireValid(
  condition,
  message = 'Проверьте данные',
  status = 400,
) {
  if (!condition) throw Object.assign(new Error(message), { status })
}
export function publish(db, school, rows, replaceId = null) {
  const { groups, instructors } = directory(db, school)
  requireValid(
    Array.isArray(rows) && rows.length && rows.length <= 100,
    'Допустимо от 1 до 100 пар',
  )
  transaction(db, () => {
    let old
    if (replaceId !== null) {
      old = db
        .prepare('SELECT * FROM lessons WHERE id=? AND school=?')
        .get(replaceId, school)
      requireValid(
        old && rows.length === 1 && old.cohort === rows[0].cohort,
        'Пара не найдена',
      )
      requireValid(
        !db.prepare('SELECT 1 FROM marks WHERE lesson=?').get(replaceId),
        'Сначала уберите отметки из журнала этой пары',
        409,
      )
      requireValid(
        (old.subject === rows[0].subject && old.teacher === rows[0].teacher) ||
          !db.prepare('SELECT 1 FROM homework WHERE lesson=?').get(replaceId),
        'К паре привязано задание. Нельзя сменить предмет или преподавателя',
        409,
      )
    }
    for (const [index, r] of rows.entries()) {
      const fail = (message) => 'Строка ' + (index + 1) + '. ' + message
      requireValid(
        r &&
          groups.includes(r.cohort) &&
          instructors.includes(r.teacher) &&
          kinds.includes(r.kind),
        fail('Уточните группу, преподавателя и тип пары'),
      )
      requireValid(
        [r.room, r.subject].every(
          (v) => typeof v === 'string' && v.trim() && v.length <= 90,
        ),
        fail('Укажите предмет и аудиторию'),
      )
      requireValid(
        /^\d{4}-\d\d-\d\d$/.test(r.day) &&
          !isNaN(Date.parse(r.day)) &&
          new Date(r.day).toISOString().startsWith(r.day),
        fail('Некорректная дата'),
      )
      requireValid(
        [r.start, r.end].every((v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v)) &&
          r.start < r.end,
        fail('Проверьте время начала и конца'),
      )
      const room = r.room.trim().toLowerCase()
      const conflict = db
        .prepare(
          'SELECT * FROM lessons WHERE school=? AND day=? AND start<? AND end>? AND id IS NOT ?',
        )
        .all(school, r.day, r.end, r.start, replaceId)
        .find(
          (v) =>
            v.cohort === r.cohort ||
            v.teacher === r.teacher ||
            v.room.toLowerCase() === room,
        )
      if (conflict)
        requireValid(
          false,
          fail(
            'Пересечение с парой «' +
              conflict.subject +
              '» (' +
              conflict.cohort +
              ', ' +
              conflict.start +
              ', ауд. ' +
              conflict.room +
              ', ' +
              conflict.teacher +
              ')',
          ),
          409,
        )
      const fields = [
        r.cohort,
        r.day,
        r.start,
        r.end,
        r.subject.trim(),
        r.teacher,
        r.room.trim(),
        r.kind,
      ]
      if (old)
        db.prepare(
          'UPDATE lessons SET cohort=?,day=?,start=?,end=?,subject=?,teacher=?,room=?,kind=? WHERE id=? AND school=?',
        ).run(...fields, replaceId, school)
      else
        db.prepare('INSERT INTO lessons VALUES(NULL,?,?,?,?,?,?,?,?,?)').run(
          ...fields,
          school,
        )
    }
    scheduleNotice(db, school, rows, old)
  })
}
