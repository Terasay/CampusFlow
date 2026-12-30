import { DatabaseSync } from 'node:sqlite'

export const dateAt = (n = 0) =>
  new Date(Date.now() + 5 * 3600000 + n * 86400000).toISOString().slice(0, 10)
export const groups = ['ИС-23-1', 'ИС-23-2']
export const instructors = [
  'Алия Омарова',
  'Тимур Сериков',
  'Мария Ким',
  'Данияр Ахметов',
]
export const subjects = [
  'Веб-разработка',
  'Базы данных',
  'Компьютерные сети',
  'Английский язык',
  'Высшая математика',
  'Алгоритмы',
]
const times = [
  ['09:00', '10:20'],
  ['10:40', '12:00'],
  ['13:00', '14:20'],
  ['14:40', '16:00'],
]
export const kinds = ['Лекция', 'Практика', 'Лабораторная']
export function openDatabase(file) {
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS students(id INTEGER PRIMARY KEY, name TEXT, cohort TEXT);
    CREATE TABLE IF NOT EXISTS lessons(id INTEGER PRIMARY KEY, cohort TEXT, day TEXT, start TEXT, end TEXT, subject TEXT, teacher TEXT, room TEXT, kind TEXT);
    CREATE TABLE IF NOT EXISTS marks(lesson INTEGER REFERENCES lessons, student INTEGER REFERENCES students, grade INTEGER, presence TEXT, PRIMARY KEY(lesson,student));`)
  if (db.prepare('SELECT 1 FROM students').get()) return db
  db.exec('BEGIN')
  for (const [g, cohort] of groups.entries()) {
    for (const name of g
      ? ['Дана Шарипова', 'Арман Оспанов', 'Илья Петров']
      : [
          'Амина Садыкова',
          'Алан Нуров',
          'Виктория Ли',
          'Ерасыл Исаев',
          'София Орлова',
          'Тимур Алиев',
        ])
      db.prepare('INSERT INTO students(name,cohort) VALUES (?,?)').run(
        name,
        cohort,
      )
    for (let i = -10; i <= 20; i++) {
      const day = dateAt(i)
      if (new Date(day).getUTCDay() === 0 && i !== 0) continue
      for (let j = 0; j < (i % 2 === 0 ? 4 : 3); j++) {
        const k = (j + 2 * g + 30 + i) % 6
        const teacher = instructors[(j + g + 20 + i) % 4]
        const id = db
          .prepare('INSERT INTO lessons VALUES(NULL,?,?,?,?,?,?,?,?)')
          .run(
            cohort,
            day,
            ...times[j],
            subjects[k],
            teacher,
            ['302', '215', '408', '107'][j + g > 3 ? 0 : j + g],
            kinds[(j + 30 + i) % 3],
          ).lastInsertRowid
        if (i < 0)
          for (const { id: student } of db
            .prepare('SELECT id FROM students WHERE cohort=?')
            .all(cohort))
            db.prepare('INSERT INTO marks VALUES(?,?,?,?)').run(
              id,
              student,
              74 + ((id * 7 + student * 5) % 27),
              'present',
            )
      }
    }
  }
  db.exec('COMMIT')
  return db
}

export function requireValid(
  condition,
  message = 'Проверьте данные',
  status = 400,
) {
  if (!condition) throw Object.assign(new Error(message), { status })
}
export function publish(db, rows, replaceId = null) {
  requireValid(
    Array.isArray(rows) && rows.length && rows.length <= 100,
    'Допустимо от 1 до 100 пар',
  )
  db.exec('BEGIN IMMEDIATE')
  try {
    if (replaceId !== null) {
      const old = db.prepare('SELECT * FROM lessons WHERE id=?').get(replaceId)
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
        .prepare('SELECT * FROM lessons WHERE day=? AND start<? AND end>?')
        .all(r.day, r.end, r.start)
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
      db.prepare('INSERT INTO lessons VALUES(?,?,?,?,?,?,?,?,?)').run(
        replaceId,
        r.cohort,
        r.day,
        r.start,
        r.end,
        r.subject.trim(),
        r.teacher,
        r.room.trim(),
        r.kind,
      )
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
