import test from 'node:test'
import assert from 'node:assert/strict'
import {
  openDatabase,
  publish,
  dateAt,
  groups,
  instructors,
  kinds,
} from './db.mjs'
import { parseSheet, spreadsheet, readLines } from './import.mjs'
import { application } from './server.mjs'
import { mkdtempSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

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
  const db = openDatabase(':memory:')
  const other = {
    ...row,
    cohort: groups[1],
    room: '305',
    teacher: instructors[1],
  }
  for (const key of ['cohort', 'room', 'teacher']) {
    assert.throws(
      () => publish(db, [row, { ...other, [key]: row[key] }]),
      /Пересечение/,
    )
    assert.equal(
      db.prepare('SELECT COUNT(*) AS n FROM lessons WHERE day=?').get(row.day)
        .n,
      0,
    )
  }
  publish(db, [row, other])
  db.close()
})
test('Перенос с конфликтом сохраняет исходную пару', () => {
  const db = openDatabase(':memory:')
  publish(db, [row, { ...row, start: '10:20', end: '11:40' }])
  const { id } = db
    .prepare('SELECT id FROM lessons WHERE day=? AND start=?')
    .get(row.day, row.start)
  assert.throws(() => publish(db, [{ ...row, end: '10:21' }], id))
  assert.equal(
    db.prepare('SELECT end FROM lessons WHERE id=?').get(id).end,
    row.end,
  )
  publish(db, [{ ...row, room: '409' }], id)
  assert.equal(
    db.prepare('SELECT room FROM lessons WHERE id=?').get(id).room,
    '409',
  )
  db.close()
})
test('Распознавание печатной строки', () => {
  const { start, end, subject, teacher, room } = row
  assert.deepEqual(readLines('Пн\n09:00 — 10:20 Алгоритмы Алия Омарова 302'), [
    { start, end, subject, teacher, room },
  ])
})
test('Экспорт и чтение Excel', async () => {
  const { cohort, ...fields } = row
  assert.deepEqual((await parseSheet(await spreadsheet([row]))).rows, [fields])
})
test('Оценка сохраняется после повторного открытия базы. Студент видит свои баллы и не может их изменить', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'campus-'))
  const path = join(dir, 'test.sqlite')
  const db = openDatabase(path)
  const server = application(db).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => {
    if (server.listening) server.close()
    if (db.isOpen) db.close()
    unlinkSync(path)
    rmdirSync(dir)
  })
  let cookie = ''
  async function api(url, body) {
    const res = await fetch(
      'http://127.0.0.1:' + server.address().port + '/api/' + url,
      {
        method: body ? 'POST' : 'GET',
        body: JSON.stringify(body),
        headers: {
          cookie,
          'Content-Type': 'application/json',
          'x-campus': '1',
        },
      },
    )
    cookie = res.headers.get('set-cookie')?.split(';')[0] || cookie
    return res
  }
  const { lessons, profiles } = await (await api('state')).json()
  const lesson = lessons.find(
    (l) => l.day === dateAt() && l.teacher === instructors[0],
  ).id
  const entry = {
    lesson,
    entries: [{ student: 1, presence: 'present', grade: 95 }],
  }
  await api('demo', { index: 2 })
  assert.equal((await api('marks', entry)).status, 403)
  await api('demo', { index: 1 })
  assert.equal((await api('marks', entry)).status, 200)
  await api('demo', { index: profiles.findIndex((p) => p.id === 1) })
  assert.equal((await api('marks', entry)).status, 403)
  assert.equal((await api('lessons', [row])).status, 403)
  const { marks } = await (await api('state')).json()
  assert.ok(marks.every((m) => m.student === 1))
  assert.equal(marks.find((m) => m.lesson === lesson).grade, 95)
  server.close()
  db.close()
  const reopened = openDatabase(path)
  assert.equal(
    reopened
      .prepare('SELECT grade FROM marks WHERE lesson=? AND student=1')
      .get(lesson).grade,
    95,
  )
  reopened.close()
})
