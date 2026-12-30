import express from 'express'
import { mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import {
  dateAt,
  groups,
  instructors,
  subjects,
  kinds,
  openDatabase,
  publish,
  requireValid,
} from './db.mjs'
import { scan, parseSheet, spreadsheet } from './import.mjs'

export function application(db) {
  const app = express()
  const sessions = new Map()
  const profiles = [
    { name: 'Айдана Ермекова', role: 'admin' },
    ...instructors.map((name) => ({ name, role: 'teacher' })),
    ...db
      .prepare('SELECT * FROM students')
      .all()
      .map((s) => ({ ...s, role: 'student' })),
  ]
  app.use(
    '/api',
    (req, res, next) => {
      res.set('Cache-Control', 'no-store')
      requireValid(
        ['localhost', '127.0.0.1'].includes(req.hostname),
        'Локальный доступ',
        403,
      )
      if (req.method !== 'GET')
        requireValid(req.get('x-campus') === '1', 'Доступ закрыт', 403)
      let sid = req.headers.cookie?.match(/(?:^|; )campus=([\w-]+)/)?.[1]
      if (!sessions.has(sid)) {
        sid = randomUUID()
        sessions.set(sid, 0)
        res.cookie('campus', sid, { httpOnly: true, sameSite: 'strict' })
      }
      req.sid = sid
      req.profile = profiles[sessions.get(sid)]
      next()
    },
    express.json(),
  )
  const admin = (req, res, next) => {
    requireValid(req.profile.role === 'admin', 'Только для администратора', 403)
    next()
  }
  app.post('/api/demo', (req, res) => {
    requireValid(Number.isInteger(req.body.index) && profiles[req.body.index])
    sessions.set(req.sid, req.body.index)
    res.json(true)
  })
  app.get('/api/state', (req, res) => {
    const p = req.profile
    const cohort = p.cohort || req.query.group || groups[0]
    requireValid(groups.includes(cohort))
    const students = db
      .prepare('SELECT * FROM students WHERE cohort=?')
      .all(cohort)
      .filter((s) => !p.id || s.id === p.id)
    const lessons = db
      .prepare('SELECT * FROM lessons WHERE cohort=? ORDER BY day,start')
      .all(cohort)
    const marks = db
      .prepare(
        'SELECT m.*,l.subject,l.day,l.teacher FROM marks m JOIN lessons l ON l.id=m.lesson WHERE l.cohort=? ORDER BY l.day DESC,l.start DESC',
      )
      .all(cohort)
      .filter((m) =>
        p.id ? m.student === p.id : p.role === 'admin' || p.name === m.teacher,
      )
    res.json({
      profiles,
      profile: p,
      cohort,
      groups,
      subjects,
      instructors,
      kinds,
      students,
      lessons,
      marks,
      today: dateAt(),
    })
  })
  app.post('/api/lessons', admin, (req, res) => {
    publish(db, req.body)
    res.json(true)
  })
  app.put('/api/lessons/:id', admin, (req, res) => {
    publish(db, req.body, Number(req.params.id))
    res.json(true)
  })
  app.delete('/api/lessons/:id', admin, (req, res) => {
    requireValid(
      !db.prepare('SELECT 1 FROM marks WHERE lesson=?').get(req.params.id),
      'У пары есть записи в журнале',
      409,
    )
    db.prepare('DELETE FROM lessons WHERE id=?').run(req.params.id)
    res.json(true)
  })
  app.post('/api/marks', (req, res) => {
    const { lesson, entries } = req.body
    const l = db.prepare('SELECT * FROM lessons WHERE id=?').get(lesson)
    requireValid(
      l &&
        (req.profile.role === 'admin' ||
          (req.profile.role === 'teacher' && l.teacher === req.profile.name)),
      'Нет доступа к этой паре',
      403,
    )
    requireValid(l.day <= dateAt(), 'Нельзя оценивать будущие пары')
    const ids = db
      .prepare('SELECT id FROM students WHERE cohort=?')
      .all(l.cohort)
      .map((s) => s.id)
    requireValid(
      Array.isArray(entries) &&
        entries.every(
          (e) =>
            ids.includes(e.student) &&
            ['present', 'absent', 'late', ''].includes(e.presence) &&
            (e.grade === null ||
              (Number.isInteger(e.grade) && e.grade >= 0 && e.grade <= 100)),
        ),
      'Проверьте оценки и посещаемость',
    )
    db.exec('BEGIN')
    try {
      for (const e of entries) {
        if (e.grade === null && !e.presence)
          db.prepare('DELETE FROM marks WHERE lesson=? AND student=?').run(
            lesson,
            e.student,
          )
        else
          db.prepare('INSERT OR REPLACE INTO marks VALUES(?,?,?,?)').run(
            lesson,
            e.student,
            e.grade,
            e.presence,
          )
      }
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
    res.json(true)
  })
  app.get('/api/export', admin, async (req, res) => {
    const rows = req.query.template
      ? [
          {
            day: dateAt(21),
            start: '09:00',
            end: '10:20',
            subject: subjects[0],
            teacher: instructors[0],
            room: '302',
            kind: kinds[0],
          },
        ]
      : db
          .prepare('SELECT * FROM lessons WHERE cohort=? ORDER BY day,start')
          .all(req.query.group)
    res.attachment('schedule.xlsx').send(await spreadsheet(rows))
  })
  app.post(
    '/api/import',
    admin,
    express.raw({ type: '*/*', limit: '8mb' }),
    async (req, res) => {
      try {
        res.json(
          req.query.photo ? await scan(req.body) : await parseSheet(req.body),
        )
      } catch (e) {
        requireValid(
          false,
          e.status
            ? e.message
            : 'Не удалось прочитать файл. Проверьте формат и качество.',
        )
      }
    },
  )
  app.use('/api', (e, req, res, next) => {
    if (!e.status) console.error(e)
    res
      .status(e.status || 500)
      .json({
        error:
          e.status === 413
            ? 'Файл слишком большой'
            : e.status
              ? e.message
              : 'Ошибка сервера',
      })
  })
  return app
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync('data', { recursive: true })
  const app = application(openDatabase('data/campus.sqlite'))
  if (process.argv.includes('--dev')) {
    const { createServer } = await import('vite')
    app.use(
      (
        await createServer({
          server: {
            middlewareMode: true,
            fs: { deny: ['**/data/**', '**/.git/**', '**/.env*'] },
          },
          appType: 'spa',
        })
      ).middlewares,
    )
  } else app.use(express.static('dist'))
  const port = Number(process.env.PORT || 4178)
  app.listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port))
}
