import { DatabaseSync } from 'node:sqlite'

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
  return db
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
  db.exec('BEGIN IMMEDIATE')
  try {
    if (replaceId !== null) {
      const old = db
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
      db.prepare('DELETE FROM lessons WHERE id=?').run(replaceId)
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
          'SELECT * FROM lessons WHERE school=? AND day=? AND start<? AND end>?',
        )
        .all(school, r.day, r.end, r.start)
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
      db.prepare('INSERT INTO lessons VALUES(?,?,?,?,?,?,?,?,?,?)').run(
        replaceId,
        r.cohort,
        r.day,
        r.start,
        r.end,
        r.subject.trim(),
        r.teacher,
        r.room.trim(),
        r.kind,
        school,
      )
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
