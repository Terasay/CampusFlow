import { requireValid, transaction } from './db.mjs'
import { notify, notifyGroup } from './notifications.mjs'

function text(value, max, required = false) {
  const result = typeof value === 'string' ? value.trim() : ''
  requireValid(
    (!required || result) && result.length <= max,
    'Проверьте текст и длину полей',
  )
  return result
}

function attach(db, task, work, file) {
  if (!file) return
  const name = text(file.name, 150, true)
  requireValid(
    !/[\\/\x00-\x1f\x7f]/.test(name) &&
      /\.(pdf|png|jpe?g|txt|docx|xlsx|pptx)$/i.test(name),
    'Недопустимое имя или формат файла',
  )
  requireValid(typeof file.data === 'string', 'Проверьте файл')
  const content = Buffer.from(file.data, 'base64')
  requireValid(
    content.length > 0 && content.length <= 5 * 1024 * 1024,
    'Размер файла должен быть от 1 байта до 5 МБ',
  )
  db.prepare(
    'INSERT INTO attachments(task,work,name,content) VALUES(?,?,?,?)',
  ).run(task, work, name, content)
}

function readFields(body, old) {
  const title = text(body.title, 120, true)
  const description = text(body.description, 8000, true)
  const due = body.due
  requireValid(
    Number.isSafeInteger(due) &&
      due < 253402214400000 &&
      (due > Date.now() || due === old?.due),
    'Укажите будущие дату и время сдачи',
  )
  return { title, description, due }
}

const base = `SELECT h.*,m.name AS instructor FROM homework h JOIN members m ON m.id=h.teacher`
export function tasksFor(db, school, cohort, profile) {
  const tasks = db
    .prepare(
      base +
        ' WHERE h.school=? AND h.cohort=? AND (? IS NULL OR h.teacher=?) ORDER BY h.closed,h.due,h.id',
    )
    .all(
      school,
      cohort,
      profile.role === 'teacher' ? profile.id : null,
      profile.id,
    )
  const result = new Map(tasks.map((t) => [t.id, { ...t, results: [] }]))
  const rows = db
    .prepare(
      `SELECT w.task,w.student,w.grade,w.status,w.submitted,w.reviewed FROM latest_work w
 JOIN homework h ON h.id=w.task
 WHERE h.school=? AND h.cohort=? AND (? IS NULL OR w.student=?) AND (? IS NULL OR h.teacher=?)`,
    )
    .all(
      school,
      cohort,
      profile.role === 'student' ? profile.id : null,
      profile.id,
      profile.role === 'teacher' ? profile.id : null,
      profile.id,
    )
  for (const r of rows) result.get(r.task).results.push(r)
  return [...result.values()]
}

function manager(p, h) {
  return p.role === 'admin' || (p.role === 'teacher' && p.id === h.teacher)
}

function authorized(db, req, studentAllowed = false) {
  const h = db
    .prepare(base + ' WHERE h.school=? AND h.id=?')
    .get(req.school.id, req.params.id)
  const p = req.profile
  requireValid(
    h &&
      (manager(p, h) ||
        (studentAllowed && p.role === 'student' && p.cohort === h.cohort)),
    'Задание недоступно',
    404,
  )
  return h
}

function ensureVersion(h, body) {
  requireValid(
    h.version === body.version,
    'Задание изменилось. Откройте его заново',
    409,
  )
}

function broadcast(db, h, title) {
  notifyGroup(
    db,
    h.school,
    h.cohort,
    'task',
    title,
    h.subject + ' · ' + h.title,
    h.id,
  )
}

export function homework(app, db) {
  app.post('/api/homework', (req, res) => {
    const p = req.profile
    const lesson = req.body.lesson
    requireValid(Number.isSafeInteger(lesson), 'Выберите пару')
    const l = db
      .prepare(
        `SELECT l.*,m.id AS owner FROM lessons l JOIN members m ON m.school=l.school AND m.name=l.teacher AND m.role='teacher' AND m.active=1 WHERE l.id=? AND l.school=?`,
      )
      .get(lesson, req.school.id)
    requireValid(
      l && (p.role === 'admin' || (p.role === 'teacher' && p.id === l.owner)),
      'Нет доступа к этой паре',
      403,
    )
    const { title, description, due } = readFields(req.body)
    const id = transaction(db, () => {
      const h = db
        .prepare(
          'INSERT INTO homework(school,cohort,teacher,subject,lesson,title,description,due,updated) VALUES(?,?,?,?,?,?,?,?,?) RETURNING *',
        )
        .get(
          l.school,
          l.cohort,
          l.owner,
          l.subject,
          lesson,
          title,
          description,
          due,
          Date.now(),
        )
      attach(db, h.id, null, req.body.file)
      broadcast(db, h, 'Новое задание')
      if (p.role === 'admin')
        notify(
          db,
          h.teacher,
          'task',
          'Добавлено задание для вашей группы',
          h.title,
          h.cohort,
          h.id,
        )
      return h.id
    })
    res.json({ id })
  })

  app.get('/api/homework/:id', (req, res) => {
    const task = authorized(db, req, true)
    const file = db
      .prepare('SELECT id,name FROM attachments WHERE task=? AND work IS NULL')
      .get(task.id)
    const history = db
      .prepare(
        `SELECT w.*,m.name,a.name AS filename,a.id AS attachment FROM work w JOIN members m ON m.id=w.student
 LEFT JOIN attachments a ON a.work=w.id WHERE w.task=? AND (? IS NULL OR w.student=?) ORDER BY w.id DESC`,
      )
      .all(
        task.id,
        req.profile.role === 'student' ? req.profile.id : null,
        req.profile.id,
      )
    res.json({ task, file, history })
  })

  app.get('/api/homework/:id/files/:file', (req, res) => {
    const task = authorized(db, req, true)
    const file = db
      .prepare(
        `SELECT a.name,a.content FROM attachments a LEFT JOIN work w ON w.id=a.work
 WHERE a.id=? AND a.task=? AND (a.work IS NULL OR ?=1 OR w.student=?)`,
      )
      .get(
        req.params.file,
        task.id,
        Number(manager(req.profile, task)),
        req.profile.id,
      )
    requireValid(file, 'Файл не найден', 404)
    res
      .attachment(file.name)
      .type('application/octet-stream')
      .set('X-Content-Type-Options', 'nosniff')
      .send(Buffer.from(file.content))
  })

  app.put('/api/homework/:id', (req, res) => {
    const h = authorized(db, req)
    ensureVersion(h, req.body)
    const { title, description, due } = readFields(req.body, h)
    const closed = Number(req.body.closed === true)
    transaction(db, () => {
      db.prepare(
        'UPDATE homework SET title=?,description=?,due=?,updated=?,closed=?,version=version+1 WHERE id=?',
      ).run(title, description, due, Date.now(), closed, h.id)
      if (req.body.removeFile || req.body.file)
        db.prepare('DELETE FROM attachments WHERE task=? AND work IS NULL').run(
          h.id,
        )
      attach(db, h.id, null, req.body.file)
      const action =
        closed !== h.closed
          ? closed
            ? 'Приём работ закрыт'
            : 'Приём работ возобновлён'
          : 'Задание изменено'
      broadcast(db, { ...h, title }, action)
      if (req.profile.role === 'admin')
        notify(db, h.teacher, 'task', action, title, h.cohort, h.id)
    })
    res.json(true)
  })

  app.post('/api/homework/:id/submit', (req, res) => {
    const p = req.profile
    requireValid(p.role === 'student', 'Только для студентов', 403)
    const h = authorized(db, req, true)
    ensureVersion(h, req.body)
    requireValid(!h.closed, 'Приём работ закрыт', 409)
    const answer = text(req.body.answer, 12000)
    requireValid(answer || req.body.file, 'Напишите ответ или добавьте файл')
    const last = db
      .prepare('SELECT id,status FROM latest_work WHERE task=? AND student=?')
      .get(h.id, p.id)
    requireValid(
      !last || last.status === 'returned',
      'Работа уже отправлена',
      409,
    )
    requireValid(
      (last?.id ?? null) === (req.body.previous ?? null),
      'Обновите задание перед повторной сдачей',
      409,
    )
    transaction(db, () => {
      const work = db
        .prepare(
          'INSERT INTO work(task,student,answer,submitted) VALUES(?,?,?,?)',
        )
        .run(h.id, p.id, answer, Date.now()).lastInsertRowid
      attach(db, h.id, work, req.body.file)
      notify(
        db,
        h.teacher,
        'submission',
        last ? 'Повторная сдача' : 'Новая работа',
        p.name + ' · ' + h.title,
        h.cohort,
        h.id,
        { student: p.id },
      )
    })
    res.json(true)
  })

  app.post('/api/homework/:id/review', (req, res) => {
    const h = authorized(db, req)
    ensureVersion(h, req.body)
    const { status, grade, work } = req.body
    requireValid(
      Number.isSafeInteger(work) &&
        (status === 'graded' || status === 'returned'),
      'Проверьте данные',
    )
    const feedback = text(req.body.feedback, 4000, status === 'returned')
    requireValid(
      status === 'returned' ||
        (Number.isInteger(grade) && grade >= 0 && grade <= 100),
      'Введите балл от 0 до 100',
    )
    const current = db
      .prepare('SELECT * FROM latest_work WHERE task=? AND id=?')
      .get(h.id, work)
    requireValid(
      current && current.status !== 'returned',
      'Эта версия уже возвращена или заменена',
      409,
    )
    requireValid(
      (req.body.reviewed ?? null) === current.reviewed,
      'Работу уже проверили. Обновите страницу',
      409,
    )
    requireValid(
      !h.closed || status !== 'returned',
      'Сначала возобновите приём работ',
      409,
    )
    transaction(db, () => {
      db.prepare(
        'UPDATE work SET status=?,grade=?,feedback=?,reviewed=? WHERE id=?',
      ).run(
        status,
        status === 'graded' ? grade : null,
        feedback,
        Date.now(),
        work,
      )
      notify(
        db,
        current.student,
        'review',
        status === 'graded'
          ? 'Работа оценена · ' + grade + '/100'
          : 'Нужна доработка',
        h.subject + ' · ' + h.title,
        h.cohort,
        h.id,
      )
    })
    res.json(true)
  })
}
