import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { requireValid } from './db.mjs'

const derive = promisify(scrypt)
const token = () => randomBytes(24).toString('base64url')
const digest = (value) => createHash('sha256').update(value).digest('hex')
const lifetime = 7 * 86400000
const emailOf = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
const codeOf = (value) => digest(String(value || '').trim())
export function label(value) {
  const text =
    typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''
  requireValid(
    text.length > 0 && text.length <= 90,
    'Заполните поле, максимум 90 символов',
  )
  return text
}

async function passwordHash(password, salt = token()) {
  requireValid(
    typeof password === 'string' &&
      password.length >= 10 &&
      password.length <= 128,
    'Пароль должен содержать от 10 до 128 символов',
  )
  const key = await derive(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  })
  return salt + ':' + key.toString('hex')
}
async function verify(password, hash) {
  const actual = await passwordHash(password, hash.split(':')[0])
  requireValid(
    timingSafeEqual(Buffer.from(actual), Buffer.from(hash)),
    'Неверная почта или пароль',
    401,
  )
}

export function accounts(app, db, cloud) {
  const cookie = {
    httpOnly: true,
    sameSite: 'strict',
    path: '/api',
    secure: cloud || process.env.COOKIE_SECURE === '1',
  }
  const attempts = new Map()
  let cleanup = 0
  function limit(req, res, next) {
    const ip = cloud ? req.get('cf-connecting-ip') : req.ip
    const key = ip + '/' + req.route.path
    const now = Date.now()
    if (now >= cleanup) {
      for (const [id, times] of attempts)
        if (now - times.at(-1) >= 60000) attempts.delete(id)
      cleanup = now + 60000
    }
    const recent = (attempts.get(key) || []).filter((t) => now - t < 60000)
    requireValid(
      recent.length < 15,
      'Слишком много попыток. Подождите минуту',
      429,
    )
    attempts.set(key, [...recent, now])
    next()
  }
  function start(req, res, user, school = null) {
    const sid = token()
    db.prepare('DELETE FROM sessions WHERE token=? OR expires<=?').run(
      req.sid,
      Date.now(),
    )
    db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(
      digest(sid),
      user,
      school,
      Date.now() + lifetime,
    )
    res.cookie('cf_session', sid, { ...cookie, maxAge: lifetime })
  }
  app.use('/api', (req, res, next) => {
    req.sid = digest(
      req.headers.cookie?.match(/(?:^|; *)cf_session=([\w-]+)/)?.[1] || '',
    )
    if (!req.is('application/octet-stream')) req.body ??= {}
    next()
  })
  app.post('/api/register', limit, async (req, res) => {
    const email = emailOf(req.body.email)
    const name = label(req.body.name)
    requireValid(
      email.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email),
      'Укажите корректную почту',
    )
    const password = await passwordHash(req.body.password)
    const recovery = token()
    const result = db
      .prepare(
        'INSERT OR IGNORE INTO users(email,name,password,recovery) VALUES(?,?,?,?)',
      )
      .run(email, name, password, digest(recovery))
    requireValid(result.changes, 'Такая почта уже зарегистрирована', 409)
    start(req, res, result.lastInsertRowid)
    res.json({ recovery })
  })
  app.post('/api/login', limit, async (req, res) => {
    const account = db
      .prepare('SELECT * FROM users WHERE email=?')
      .get(emailOf(req.body.email))
    await verify(
      req.body.password,
      account?.password || token() + ':' + '0'.repeat(128),
    )
    requireValid(
      account &&
        db
          .prepare('SELECT 1 FROM users WHERE id=? AND password=?')
          .get(account.id, account.password),
      'Повторите вход',
      401,
    )
    start(req, res, account.id)
    res.json(true)
  })
  app.post('/api/recover', limit, async (req, res) => {
    const recovery = token()
    const password = await passwordHash(req.body.password)
    const account = db
      .prepare(
        'UPDATE users SET password=?,recovery=? WHERE email=? AND recovery=? RETURNING id',
      )
      .get(
        password,
        digest(recovery),
        emailOf(req.body.email),
        codeOf(req.body.code),
      )
    requireValid(account, 'Проверьте почту и код восстановления')
    db.prepare('DELETE FROM sessions WHERE user=?').run(account.id)
    start(req, res, account.id)
    res.json({ recovery })
  })
  app.post('/api/logout', (req, res) => {
    db.prepare('DELETE FROM sessions WHERE token=?').run(req.sid)
    res.clearCookie('cf_session', cookie).json(true)
  })
  app.use('/api', (req, res, next) => {
    const account = db
      .prepare(
        'SELECT u.id,u.name,u.email,s.school FROM sessions s JOIN users u ON s.user=u.id WHERE token=? AND expires>?',
      )
      .get(req.sid, Date.now())
    if (!account && req.path === '/account' && req.method === 'GET')
      return res.json(null)
    requireValid(account, 'Войдите в аккаунт', 401)
    const schools = db
      .prepare(
        'SELECT s.id,s.name,s.city,m.role FROM schools s JOIN members m ON m.school=s.id WHERE m.user=? AND m.active=1 ORDER BY s.id',
      )
      .all(account.id)
    req.account = account
    req.schools = schools
    req.school = schools.find((s) => s.id === account.school) || schools[0]
    next()
  })
  app.get('/api/account', (req, res) =>
    res.json({ ...req.account, school: req.school?.id, schools: req.schools }),
  )
  app.post('/api/password', limit, async (req, res) => {
    const user = req.account.id
    const { password } = db
      .prepare('SELECT password FROM users WHERE id=?')
      .get(user)
    await verify(req.body.current, password)
    const next = await passwordHash(req.body.password)
    const recovery = token()
    requireValid(
      db
        .prepare(
          'UPDATE users SET password=?, recovery=? WHERE id=? AND password=?',
        )
        .run(next, digest(recovery), user, password).changes,
      'Повторите вход',
      401,
    )
    db.prepare('DELETE FROM sessions WHERE user=?').run(user)
    start(req, res, user, req.school?.id ?? null)
    res.json({ recovery })
  })
  function select(req, res, school) {
    db.prepare('UPDATE sessions SET school=? WHERE token=?').run(
      school,
      req.sid,
    )
    res.json(true)
  }
  app.post('/api/switch', (req, res) => {
    requireValid(
      req.schools.some((s) => s.id === req.body.school),
      'Нет доступа',
      403,
    )
    select(req, res, req.body.school)
  })
  app.post('/api/schools', (req, res) => {
    const name = label(req.body.name),
      city = label(req.body.city),
      group = label(req.body.group)
    const id = db.transaction(() => {
      const id = db
        .prepare('INSERT INTO schools(name,city) VALUES(?,?)')
        .run(name, city).lastInsertRowid
      db.prepare(
        "INSERT INTO members(school,user,role,name) VALUES(?,?,'admin',?)",
      ).run(id, req.account.id, req.account.name)
      db.prepare('INSERT INTO cohorts VALUES(?,?)').run(id, group)
      return id
    })
    select(req, res, id)
  })
  app.post('/api/join', limit, (req, res) => {
    const member = db
      .prepare(
        'SELECT m.id,m.school FROM invites i JOIN members m ON m.id=i.member WHERE i.hash=? AND i.expires>? AND m.active=1 AND m.user IS NULL',
      )
      .get(codeOf(req.body.code), Date.now())
    requireValid(member, 'Код недействителен или истёк')
    requireValid(
      !db
        .prepare('SELECT 1 FROM members WHERE school=? AND user=?')
        .get(member.school, req.account.id),
      'Вы уже зарегистрированы в этом заведении',
      409,
    )
    requireValid(
      db
        .prepare('UPDATE members SET user=? WHERE id=? AND user IS NULL')
        .run(req.account.id, member.id).changes,
      'Код уже использован',
    )
    db.prepare('DELETE FROM invites WHERE member=?').run(member.id)
    select(req, res, member.school)
  })
  app.use('/api', (req, res, next) => {
    requireValid(req.school, 'Создайте заведение или введите код', 403)
    const id = req.school.id
    if (req.method !== 'GET')
      requireValid(
        req.get('x-school') === String(id),
        'Сменилось учебное заведение. Обновите страницу',
        409,
      )
    req.profile = db
      .prepare(
        'SELECT id,name,role,cohort FROM members WHERE school=? AND user=? AND active=1',
      )
      .get(id, req.account.id)
    next()
  })
  app.post('/api/groups', admin, (req, res) => {
    const group = label(req.body.name)
    requireValid(
      db
        .prepare('INSERT OR IGNORE INTO cohorts VALUES(?,?)')
        .run(req.school.id, group).changes,
      'Такая группа уже есть',
      409,
    )
    res.json({ group })
  })
  app.post('/api/members', admin, (req, res) => {
    const { role, cohort } = req.body
    const school = req.school.id
    requireValid(
      role === 'teacher' ||
        (role === 'student' &&
          db
            .prepare('SELECT 1 FROM cohorts WHERE school=? AND name=?')
            .get(school, cohort)),
      'Проверьте группу и роль',
    )
    const result = db
      .prepare(
        'INSERT OR IGNORE INTO members(school,name,role,cohort) VALUES(?,?,?,?)',
      )
      .run(
        school,
        label(req.body.name),
        role,
        role === 'student' ? cohort : null,
      )
    requireValid(
      result.changes,
      'Такой преподаватель уже есть. Уточните имя',
      409,
    )
    res.json({ id: result.lastInsertRowid })
  })
  app.post('/api/members/:id/:action', admin, (req, res) => {
    const m = db
      .prepare(
        "SELECT * FROM members WHERE id=? AND school=? AND role!='admin'",
      )
      .get(req.params.id, req.school.id)
    requireValid(m, 'Участник не найден', 404)
    const action = req.params.action
    if (action === 'invite') {
      requireValid(!m.user && m.active, 'Приглашение недоступно')
      const code = token()
      db.prepare('INSERT OR REPLACE INTO invites VALUES(?,?,?)').run(
        m.id,
        digest(code),
        Date.now() + lifetime,
      )
      return res.json({ code })
    }
    requireValid(['enable', 'disable', 'revoke'].includes(action))
    db.prepare('DELETE FROM invites WHERE member=?').run(m.id)
    if (action !== 'revoke')
      db.prepare('UPDATE members SET active=? WHERE id=?').run(
        Number(action === 'enable'),
        m.id,
      )
    res.json(true)
  })
}
export function admin(req, res, next) {
  requireValid(req.profile.role === 'admin', 'Только для администратора', 403)
  next()
}
