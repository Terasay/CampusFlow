import test from 'node:test'
import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import { openDatabase } from './sqlite.mjs'
import { publish, dateAt, kinds } from './db.mjs'
import { readLines } from './src/readLines.ts'
import { parseSheet, spreadsheet } from './import.mjs'
const groups = ['ИС-1', 'ИС-2'],
  instructors = ['Алия Омарова', 'Тимур Сериков']
function fixture() {
  const db = openDatabase(':memory:')
  db.prepare("INSERT INTO schools VALUES(1,'Колледж','Кокшетау')").run()
  for (const g of groups) db.prepare('INSERT INTO cohorts VALUES(1,?)').run(g)
  for (const t of instructors)
    db.prepare(
      "INSERT INTO members(name,role,school) VALUES(?,'teacher',1)",
    ).run(t)
  return db
}
const row = {
  day: dateAt(35),
  start: '09:00',
  end: '10:20',
  teacher: instructors[0],
  subject: 'Алгоритмы',
  room: '302',
  kind: kinds[0],
  cohort: groups[0],
}
test('Конфликты по группе, аудитории и преподавателю отменяют весь импорт', () => {
  const db = fixture()
  const other = {
    ...row,
    cohort: groups[1],
    room: '305',
    teacher: instructors[1],
  }
  for (const key of ['cohort', 'room', 'teacher']) {
    assert.throws(
      () => publish(db, 1, [row, { ...other, [key]: row[key] }]),
      /Пересечение/,
    )
    assert.equal(
      db.prepare('SELECT COUNT(*) AS n FROM lessons WHERE day=?').get(row.day)
        .n,
      0,
    )
  }
  publish(db, 1, [row, other])
  db.close()
})
test('Перенос с конфликтом сохраняет исходную пару', () => {
  const db = fixture()
  publish(db, 1, [row, { ...row, start: '10:20', end: '11:40' }])
  const { id } = db
    .prepare('SELECT id FROM lessons WHERE day=? AND start=?')
    .get(row.day, row.start)
  assert.throws(() => publish(db, 1, [{ ...row, end: '10:21' }], id))
  assert.equal(
    db.prepare('SELECT end FROM lessons WHERE id=?').get(id).end,
    row.end,
  )
  publish(db, 1, [{ ...row, room: '409' }], id)
  assert.equal(
    db.prepare('SELECT room FROM lessons WHERE id=?').get(id).room,
    '409',
  )
  db.close()
})
test('Распознавание печатной строки', () => {
  const { start, end, subject, teacher, room } = row
  assert.deepEqual(
    readLines('Пн\n09:00 — 10:20 Алгоритмы Алия Омарова 302', instructors),
    [{ start, end, subject, teacher, room }],
  )
})
test('Экспорт и чтение Excel', async () => {
  const { cohort, ...fields } = row
  assert.deepEqual((await parseSheet(await spreadsheet([row]))).rows, [fields])
})
test('Импорт строк расписания на казахском и английском', () => {
  const { start, end } = row
  assert.deepEqual(
    readLines(
      '09:00 – 10:20 Қазақ тілі Әлия Өмірбек 302\n09:00 – 10:20 English A. Kim Room 302B',
      ['Әлия Өмірбек', 'A. Kim'],
    ),
    [
      {
        start,
        end,
        subject: 'Қазақ тілі',
        teacher: 'Әлия Өмірбек',
        room: '302',
      },
      { start, end, subject: 'English', teacher: 'A. Kim', room: '302B' },
    ],
  )
})
test('Перевод Excel сохраняет названия предметов, преподавателей и типы пар', async () => {
  const { cohort, ...fields } = row
  const lessons = kinds.map((kind) => ({
    ...fields,
    kind,
    subject: 'Расписание',
    teacher: 'Әлия Өмірбек',
  }))
  for (const [lang, name, date, lecture] of [
    ['kk', 'Кесте', 'Күні', 'Дәріс'],
    ['en', 'Schedule', 'Date', 'Lecture'],
  ]) {
    const buffer = await spreadsheet(lessons, lang)
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(buffer)
    const sheet = workbook.getWorksheet(name)
    assert.equal(sheet.getCell('A1').text, date)
    assert.equal(sheet.getCell('G2').text, lecture)
    assert.deepEqual((await parseSheet(buffer)).rows, lessons)
  }
})
