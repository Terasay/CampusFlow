import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { unstable_dev } from 'wrangler'
import { parseSheet } from './import.mjs'

test('Workers сохраняет сессию, задания и вложения после перезапуска', async (t) => {
  const temporary = mkdtempDisposableSync(join(tmpdir(), 'campusflow-'))
  const start = () =>
    unstable_dev('worker.mjs', {
      config: 'wrangler.jsonc',
      port: 0,
      ip: '127.0.0.1',
      local: true,
      persistTo: temporary.path,
      logLevel: 'error',
      experimental: {
        disableExperimentalWarning: true,
        watch: false,
        disableDevRegistry: true,
      },
    })
  let worker = await start()
  t.after(async () => {
    await worker.stop()
    temporary.remove()
  })
  const request = (path, options) =>
    fetch('http://127.0.0.1:' + worker.port + path, options)
  const home = await request('/')
  assert.equal(home.status, 200)
  assert.equal((await request('/healthz')).status, 200)
  assert.equal((await request('/api/state')).status, 401)
  assert.equal(
    (
      await request('/api/account', {
        headers: { origin: 'https://other.example.org' },
      })
    ).status,
    403,
  )
  const headers = { 'x-campus': '1', 'content-type': 'application/json' }
  async function api(route, body, status = 200) {
    const response = await request('/api/' + route, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : undefined,
    })
    assert.equal(response.status, status, route)
    const cookie = response.headers.get('set-cookie')
    if (cookie) {
      assert.match(cookie, /HttpOnly; Secure; SameSite=Strict/)
      headers.cookie = cookie.split(';')[0]
    }
    if (route.startsWith('export') || route.includes('/files/'))
      return Buffer.from(await response.arrayBuffer())
    return response.json()
  }
  await api('register', {
    name: 'Alex',
    email: randomUUID() + '@example.org',
    password: randomUUID(),
  })
  await api('schools', { name: 'College', group: 'CS', city: 'Kokshetau' })
  headers['x-school'] = String((await api('account')).school)
  await api('members', { name: 'Dana', role: 'teacher' })
  const sheet = await api('export?template=1&lang=kk')
  const { rows } = await parseSheet(sheet)
  const lesson = { ...rows[0], cohort: 'CS' }
  await api('lessons', [lesson, lesson], 409)
  assert.equal((await api('state')).lessons.length, 0)
  await api('lessons', [lesson])
  const bytes = Buffer.alloc(5 * 1024 * 1024, 65)
  const { id } = await api('homework', {
    lesson: (await api('state')).lessons[0].id,
    title: 'Test',
    description: 'Test',
    due: Date.now() + 3600000,
    file: { name: 'test.txt', data: bytes.toString('base64') },
  })
  await worker.stop()
  worker = await start()
  const path = 'homework/' + id
  const { file } = await api(path)
  assert.equal(file.name, 'test.txt')
  const restored = await api(path + '/files/' + file.id)
  assert.ok(bytes.equals(restored))
})
