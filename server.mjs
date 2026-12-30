import express from 'express'
import { mkdirSync } from 'node:fs'
import { accounts, admin } from './accounts.mjs'
import { homework, tasksFor } from './homework.mjs'
import {
  notifications,
  scheduleNotice,
  journalNotice,
} from './notifications.mjs'
import { pathToFileURL } from 'node:url'
import {
  dateAt,
  directory,
  kinds,
  openDatabase,
  publish,
  requireValid,
  transaction,
} from './db.mjs'
import { scan, parseSheet, spreadsheet, sheetText } from './import.mjs'

export function application(db) {
  const app = express()
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    requireValid(
      ['localhost', '127.0.0.1'].includes(req.hostname),
      'Локальный доступ',
      403,
    )
    if (req.method !== 'GET')
      requireValid(req.get('x-campus') === '1', 'Доступ закрыт', 403)
    next()
  })
  app.use('/api/homework', express.json({ limit: '8mb' }))
  app.use('/api', express.json())
  accounts(app, db)
  homework(app, db)
  notifications(app, db)
  app.get('/api/state', (req, res) => {
    const school = req.school.id
    const p = req.profile
    const { groups, instructors } = directory(db, school)
    const cohort = p.cohort || req.query.group || groups[0]
    requireValid(groups.includes(cohort))
    const students = db
      .prepare(
        "SELECT id,name FROM members WHERE school=? AND role='student' AND cohort=? AND active=1 ORDER BY name",
      )
      .all(school, cohort)
      .filter((s) => p.role !== 'student' || s.id === p.id)
    const lessons = db
      .prepare(
        'SELECT * FROM lessons WHERE school=? AND cohort=? ORDER BY day,start',
      )
      .all(school, cohort)
    const marks = db
      .prepare(
        'SELECT m.*,l.subject,l.day,l.teacher FROM marks m JOIN lessons l ON l.id=m.lesson WHERE l.school=? AND l.cohort=? ORDER BY l.day DESC,l.start DESC',
      )
      .all(school, cohort)
      .filter((m) =>
        p.role === 'student'
          ? m.student === p.id
          : p.role === 'admin' || p.name === m.teacher,
      )
    const members =
      p.role === 'admin'
        ? db
            .prepare(
              "SELECT m.id,m.name,m.role,m.cohort,m.active,m.user IS NOT NULL AS linked,i.expires FROM members m LEFT JOIN invites i ON i.member=m.id WHERE m.school=? AND m.role!='admin' ORDER BY m.id DESC",
            )
            .all(school)
        : []
    const subjects = [...new Set(lessons.map((l) => l.subject))]
    res.json({
      school: req.school,
      profile: p,
      cohort,
      groups: p.cohort ? [p.cohort] : groups,
      subjects,
      instructors,
      kinds,
      students,
      lessons,
      tasks: tasksFor(db, school, cohort, p),
      marks,
      members,
      today: dateAt(),
    })
  })
  app.post('/api/lessons', admin, (req, res) => {
    publish(db, req.school.id, req.body)
    res.json(true)
  })
  app.put('/api/lessons/:id', admin, (req, res) => {
    publish(db, req.school.id, req.body, Number(req.params.id))
    res.json(true)
  })
  app.delete('/api/lessons/:id', admin, (req, res) => {
    requireValid(
      !db
        .prepare(
          'SELECT 1 FROM marks m JOIN lessons l ON m.lesson=l.id WHERE lesson=? AND l.school=?',
        )
        .get(req.params.id, req.school.id),
      'У пары есть записи в журнале',
      409,
    )
    transaction(db, () => {
      const old = db
        .prepare('DELETE FROM lessons WHERE id=? AND school=? RETURNING *')
        .get(req.params.id, req.school.id)
      requireValid(old, 'Пара не найдена', 404)
      scheduleNotice(db, req.school.id, [], old)
    })
    res.json(true)
  })
  app.post('/api/marks', (req, res) => {
    const { lesson, entries } = req.body
    const l = db
      .prepare('SELECT * FROM lessons WHERE id=? AND school=?')
      .get(lesson, req.school.id)
    requireValid(
      l &&
        (req.profile.role === 'admin' ||
          (req.profile.role === 'teacher' && l.teacher === req.profile.name)),
      'Нет доступа к этой паре',
      403,
    )
    requireValid(l.day <= dateAt(), 'Нельзя оценивать будущие пары')
    const ids = db
      .prepare(
        "SELECT id FROM members WHERE role='student' AND school=? AND cohort=? AND active=1",
      )
      .all(req.school.id, l.cohort)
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
    transaction(db, () => {
      for (const e of entries) {
        const previous = db
          .prepare(
            'SELECT grade,presence FROM marks WHERE lesson=? AND student=?',
          )
          .get(lesson, e.student)
        journalNotice(db, l, e, previous)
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
    })
    res.json(true)
  })
  app.get('/api/export', admin, async (req, res) => {
    const { instructors } = directory(db, req.school.id)
    const rows = req.query.template
      ? [
          {
            day: dateAt(21),
            start: '09:00',
            end: '10:20',
            subject: sheetText('Название предмета', req.query.lang),
            teacher:
              instructors[0] || sheetText('Имя преподавателя', req.query.lang),
            room: '302',
            kind: kinds[0],
          },
        ]
      : db
          .prepare(
            'SELECT * FROM lessons WHERE school=? AND cohort=? ORDER BY day,start',
          )
          .all(req.school.id, req.query.group || '')
    res
      .attachment('schedule.xlsx')
      .send(await spreadsheet(rows, req.query.lang))
  })
  app.post(
    '/api/import',
    admin,
    express.raw({ type: '*/*', limit: '8mb' }),
    async (req, res) => {
      try {
        res.json(
          req.query.photo
            ? await scan(
                req.body,
                directory(db, req.school.id).instructors,
                req.query.lang,
              )
            : await parseSheet(req.body),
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
  app.use('/api', (req, res) => res.status(404).json({ error: 'Не найдено' }))
  app.use('/api', (e, req, res, next) => {
    if (!e.status) console.error(e)
    res.status(e.status || 500).json({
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
  const app = application(openDatabase('data/campusflow.sqlite'))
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
