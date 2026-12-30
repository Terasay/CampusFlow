import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { application } from './server.mjs'
import { openDatabase, dateAt } from './db.mjs'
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
