import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { application } from './api.mjs'
import { openDatabase } from './sqlite.mjs'
import { dateAt } from './db.mjs'
import { parseSheet } from './import.mjs'

async function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'cf-'))
  const path = join(dir, 'db')
  let db, server, base
  async function start() {
    db = openDatabase(path)
    server = application(db).listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    base = 'http://127.0.0.1:' + server.address().port + '/api/'
  }
  function close() {
    server.close()
    db.close()
  }
  await start()
  t.after(() => {
    close()
    unlinkSync(path)
    rmdirSync(dir)
  })
  function client() {
    let cookie = '',
      school = ''
    async function api(
      url,
      body,
      status = 200,
      method = body ? 'POST' : 'GET',
    ) {
      const res = await fetch(base + url, {
        method,
        headers: {
          cookie,
          'x-campus': '1',
          'x-school': String(school),
          'content-type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
      })
      cookie = res.headers.get('set-cookie')?.split(';')[0] || cookie
      if (url.startsWith('export') && res.ok)
        return parseSheet(Buffer.from(await res.arrayBuffer()))
      if (url.includes('/files/') && res.ok) return res.text()
      const value = await res.json()
      assert.equal(res.status, status, url + ' ' + (value?.error || ''))
      if (['schools', 'join', 'switch', 'login'].includes(url) && res.ok)
        school = (await api('account')).school
      return value
    }
    return api
  }
  return {
    client,
    database: () => db,
    restart: async () => {
      close()
      await start()
    },
  }
}
const password = randomUUID()
const user = (name) => ({ name, email: name + '@example.org', password })
const school = { name: 'Колледж', city: 'Кокшетау', group: 'ИС' }
const row = {
  day: dateAt(),
  cohort: 'ИС',
  subject: 'Физика',
  start: '08:30',
  end: '09:40',
  room: '1',
  kind: 'Лекция',
  teacher: 'Ким',
}
test('Регистрация, повторный вход, смена пароля, отзыв сессий и резервный код', async (t) => {
  const { client, restart } = await setup(t)
  const a = client(),
    b = client(),
    p = user('Anna')
  assert.equal(await a('account'), null)
  await a('state', null, 401)
  await a('demo', { index: 0 }, 401)
  const { recovery } = await a('register', p)
  await b('register', { ...p, email: p.email.toUpperCase() }, 409)
  await b('login', { ...p, password: randomUUID() }, 401)
  await b('login', p)
  await restart()
  assert.equal((await a('account')).email, p.email.toLowerCase())
  const changed = randomUUID()
  const { recovery: code } = await a('password', {
    current: password,
    password: changed,
  })
  assert.equal(await b('account'), null)
  await b('recover', { ...p, code: recovery }, 400)
  await b('recover', { ...p, code })
  await a('recover', { ...p, code }, 400)
  assert.equal(await a('account'), null)
  await b('logout', {})
  assert.equal(await b('account'), null)
  await a('login', p)
})
test('Изоляция заведений, расписаний, журналов, приглашений и доступа преподавателя', async (t) => {
  const { client, restart } = await setup(t)
  const a = client(),
    b = client(),
    teacher = client(),
    student = client()
  for (const [i, c] of [a, b, teacher, student].entries())
    await c('register', user('person' + i))
  for (const c of [a, b]) {
    await c('schools', school)
    const state = await c('state')
    assert.deepEqual(state.lessons, [])
    assert.deepEqual(state.members, [])
    await c('members', { name: 'Ким', role: 'teacher' })
    await c('lessons', [row])
  }
  const state = await a('state')
  const lesson = state.lessons[0].id
  const id = state.members[0].id
  await b('lessons/' + lesson, null, 404, 'DELETE')
  await b('lessons/' + lesson, [row], 400, 'PUT')
  await b('members/' + id + '/invite', {}, 404)
  const invite = 'members/' + id + '/invite'
  const old = await a(invite, {})
  const { code } = await a(invite, {})
  await teacher('join', old, 400)
  await teacher('join', { code, role: 'admin' })
  await student('join', { code }, 400)
  await teacher('groups', { name: 'illegal' }, 403)
  await teacher('lessons', [row], 403)
  await teacher('export?group=ИС', null, 403)
  const sid = (
    await a('members', { role: 'student', name: 'Алан', cohort: 'ИС' })
  ).id
  const path = 'members/' + sid + '/'
  const temp = await a(path + 'invite', {})
  await a(path + 'revoke', {})
  await student('join', temp, 400)
  await student('join', await a(path + 'invite', {}))
  const book = {
    lesson,
    entries: [{ student: sid, presence: 'present', grade: 91 }],
  }
  await student('marks', book, 403)
  await b('marks', book, 403)
  await teacher('marks', book)
  await a('members', { name: 'Другой', role: 'teacher' })
  await a('lessons', [
    { ...row, start: '11:00', end: '12:00', teacher: 'Другой' },
  ])
  await teacher(
    'marks',
    { ...book, lesson: (await a('state')).lessons[1].id },
    403,
  )
  await restart()
  assert.equal((await student('state')).marks[0].grade, 91)
  assert.deepEqual((await b('state')).marks, [])
  assert.equal((await b('export?group=ИС')).rows.length, 1)
  await a(path + 'disable', {})
  await student('state', null, 403)
  await a(path + 'enable', {})
  assert.equal((await student('state')).profile.role, 'student')
  await a('schools', { ...school, name: 'Новый' })
  assert.equal((await a('state')).lessons.length, 0)
  await a('switch', { school: state.school.id })
  assert.equal((await a('state')).lessons.length, 2)
})

async function classroom(t) {
  const service = await setup(t)
  const { client } = service
  const admin = client()
  await admin('register', user('admin'))
  await admin('schools', school)
  const join = async (name, role, cohort = school.group) => {
    const c = client()
    const { id } = await admin('members', { name, role, cohort })
    await c('register', user('user' + id))
    await c('join', await admin('members/' + id + '/invite', {}))
    return c
  }
  const teacher = await join(row.teacher, 'teacher')
  const student = await join('Ника', 'student')
  await admin('lessons', [row])
  const lesson = (await teacher('state')).lessons[0].id
  const assignment = {
    lesson,
    title: 'Кинематика',
    description: 'Определите ускорение.',
    due: Date.now() + 7200000,
  }
  return { ...service, teacher, student, admin, assignment, join }
}
test('Проверка, доработка, сроки, версии, вложения и личные уведомления', async (t) => {
  const { teacher, student, admin, assignment, join, restart, database } =
    await classroom(t)
  const other = await join('Лиза', 'student')
  const stranger = await join('Другой', 'teacher')
  const file = {
    name: 'Условие.txt',
    data: Buffer.from('распечатка').toString('base64'),
  }
  await student('homework', assignment, 403)
  await stranger('homework', assignment, 403)
  await teacher('homework', { ...assignment, due: Date.now() - 60000 }, 400)
  await teacher(
    'homework',
    { ...assignment, file: { ...file, name: 'bad.exe' } },
    400,
  )
  assert.equal((await student('state')).tasks.length, 0)
  const { id } = await teacher('homework', { ...assignment, file })
  const task = 'homework/' + id
  const detail = await student(task)
  assert.equal(detail.task.title, assignment.title)
  assert.equal(await student(task + '/files/' + detail.file.id), 'распечатка')
  assert.equal((await stranger('state')).tasks.length, 0)
  await stranger(task, null, 404)
  const news = async (c) => (await c('notifications')).items
  const first = (await news(student))[0]
  assert.equal(first.kind, 'task')
  assert.equal(first.task, id)
  await other('notifications/read', { id: first.id })
  assert.equal((await news(student))[0].seen, 0)
  await student('notifications/read', { through: first.id })
  assert.equal((await student('notifications')).unread, 0)
  database().prepare('UPDATE homework SET updated=updated-7200000').run()
  assert.equal((await news(student))[0].kind, 'deadline')
  assert.equal((await student('notifications')).unread, 1)
  await student(task + '/submit', { version: 1, answer: ' ' }, 400)
  await student(task + '/submit', {
    version: 1,
    answer: '3',
    file: { name: 'Ответ.txt', data: Buffer.from('answer').toString('base64') },
  })
  await student(task + '/submit', { version: 1, answer: '4' }, 409)
  const submitted = (await teacher(task)).history[0]
  assert.equal((await news(teacher))[0].kind, 'submission')
  assert.equal((await news(teacher))[0].student, submitted.student)
  assert.equal((await other(task)).history.length, 0)
  assert.equal((await other('state')).tasks[0].results.length, 0)
  assert.equal(await teacher(task + '/files/' + submitted.attachment), 'answer')
  await other(task + '/files/' + submitted.attachment, null, 404)
  const review = {
    version: 1,
    work: submitted.id,
    status: 'returned',
    feedback: 'Проверьте знак',
  }
  await other(task + '/review', review, 404)
  await stranger(task + '/review', review, 404)
  await teacher(task + '/review', { ...review, feedback: '' }, 400)
  await teacher(task + '/review', review)
  assert.equal((await student(task)).history[0].feedback, review.feedback)
  await student(task + '/submit', {
    answer: '-3',
    previous: submitted.id,
    version: 1,
  })
  const final = (await teacher(task)).history[0]
  const grade = { work: final.id, version: 1, status: 'graded', grade: 0 }
  await teacher(task + '/review', { ...grade, grade: 101 }, 400)
  await teacher(task + '/review', { ...grade, work: submitted.id }, 409)
  await teacher(task + '/review', grade)
  await teacher(task + '/review', grade, 409)
  assert.equal((await news(student))[0].kind, 'review')
  assert.equal(
    (await news(other)).some((n) => n.kind === 'review'),
    false,
  )
  await restart()
  assert.equal((await student('state')).tasks[0].results[0].grade, 0)
  assert.equal((await student(task)).history.length, 2)
  await admin(
    'lessons/' + assignment.lesson,
    [{ ...row, room: '402' }],
    200,
    'PUT',
  )
  assert.equal((await student(task)).task.lesson, assignment.lesson)
  await admin('lessons/' + assignment.lesson, null, 200, 'DELETE')
  assert.equal((await student(task)).task.lesson, null)
  assert.equal((await news(teacher))[0].title, 'Пара отменена')
})
test('Изоляция заданий по группам и заведениям, закрытие и повторное открытие', async (t) => {
  const { teacher, student, admin, assignment, join, client, database } =
    await classroom(t)
  await admin('groups', { name: 'ИТ' })
  const outside = await join('Вася', 'student', 'ИТ')
  const b = client()
  await b('register', user('another-admin'))
  await b('schools', school)
  const { id } = await teacher('homework', assignment)
  const task = 'homework/' + id
  for (const c of [b, outside]) {
    assert.deepEqual((await c('state')).tasks, [])
    assert.equal((await c('notifications')).unread, 0)
    await c(task, null, 404)
    await c(task, assignment, 404, 'PUT')
  }
  await outside(task + '/submit', { version: 1, answer: '42' }, 404)
  await teacher(task, { ...assignment, version: 1, closed: true }, 200, 'PUT')
  await student(task + '/submit', { version: 2, answer: 'x' }, 409)
  await teacher(task, { ...assignment, version: 2, closed: false }, 200, 'PUT')
  await student(task + '/submit', { version: 2, answer: 'x' }, 409)
  database()
    .prepare('UPDATE homework SET due=? WHERE id=?')
    .run(Date.now() - 10000, id)
  await student(task + '/submit', { version: 3, answer: '42' })
  const { history } = await teacher(task)
  assert.ok(history[0].submitted > (await teacher(task)).task.due)
  assert.equal((await teacher('notifications')).items[0].kind, 'deadline')
  const entry = {
    lesson: assignment.lesson,
    entries: [{ student: history[0].student, grade: 77, presence: 'present' }],
  }
  await teacher('marks', entry)
  await teacher('marks', entry)
  assert.equal(
    (await student('notifications')).items.filter((n) => n.kind === 'journal')
      .length,
    1,
  )
  await admin('members/' + entry.entries[0].student + '/disable', {})
  await student(task, null, 403)
  await student('notifications', null, 403)
})
