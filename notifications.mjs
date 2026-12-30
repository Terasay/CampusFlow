export function notify(
  db,
  member,
  kind,
  title,
  message,
  cohort,
  task = null,
  { key = null, day = null, student = null } = {},
) {
  db.prepare(
    `INSERT INTO notices(member,kind,title,message,cohort,task,created,dedupe,day,student)
 VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(member,dedupe) DO NOTHING`,
  ).run(
    member,
    kind,
    title,
    message,
    cohort,
    task,
    Date.now(),
    key,
    day,
    student,
  )
}

export function notifyGroup(
  db,
  school,
  cohort,
  kind,
  title,
  message,
  task = null,
  day = null,
) {
  const students = db
    .prepare(
      "SELECT id FROM members WHERE school=? AND role='student' AND cohort=? AND active=1",
    )
    .all(school, cohort)
  for (const { id } of students)
    notify(db, id, kind, title, message, cohort, task, { day })
}

export function scheduleNotice(db, school, rows, old) {
  const before = old && slot(old)
  if (
    old &&
    rows.length &&
    ['day', 'start', 'end', 'teacher', 'subject', 'room', 'kind'].every(
      (k) => old[k] === rows[0][k],
    )
  )
    return
  const send = (id, title, message, cohort, day) =>
    notify(db, id, 'schedule', title, message, cohort, null, { day })
  const teacherId = (name) =>
    db
      .prepare(
        "SELECT id FROM members WHERE school=? AND role='teacher' AND name=? AND active=1",
      )
      .get(school, name)?.id
  if (old && (!rows.length || old.teacher !== rows[0].teacher)) {
    const id = teacherId(old.teacher)
    if (id) send(id, 'Пара отменена', before, old.cohort, old.day)
  }
  if (!rows.length) {
    notifyGroup(
      db,
      school,
      old.cohort,
      'schedule',
      'Пара отменена',
      before,
      null,
      old.day,
    )
    return
  }
  const groups = new Map(),
    teachers = new Map()
  for (const row of rows) {
    for (const [list, k] of [
      [groups, row.cohort],
      [teachers, row.teacher],
    ]) {
      if (!list.has(k)) list.set(k, [])
      list.get(k).push(row)
    }
  }
  function summary(list) {
    if (old) return ['Изменение в расписании', before + ' → ' + slot(list[0])]
    if (list.length === 1) return ['Новая пара', slot(list[0])]
    return [
      'Обновлено расписание',
      'Добавлено занятий: ' +
        list.length +
        '. ' +
        list.slice(0, 3).map(slot).join(' · ') +
        (list.length > 3 ? '…' : ''),
    ]
  }
  for (const [cohort, list] of groups)
    notifyGroup(
      db,
      school,
      cohort,
      'schedule',
      ...summary(list),
      null,
      list[0].day,
    )
  for (const [name, list] of teachers) {
    const id = teacherId(name)
    if (id) send(id, ...summary(list), list[0].cohort, list[0].day)
  }
}
function slot(l) {
  return (
    l.subject +
    ' · ' +
    l.day.split('-').reverse().join('.') +
    ' · ' +
    l.start +
    '–' +
    l.end +
    ' · ' +
    l.cohort +
    ' · ауд. ' +
    l.room +
    ' · ' +
    l.teacher +
    ' · ' +
    l.kind
  )
}
export function journalNotice(db, l, entry, previous) {
  const changes = []
  if ((previous?.grade ?? null) !== entry.grade)
    changes.push(
      entry.grade === null ? 'оценка снята' : 'балл ' + entry.grade + '/100',
    )
  if ((previous?.presence || '') !== entry.presence)
    changes.push(
      {
        present: 'присутствие',
        absent: 'пропуск',
        late: 'опоздание',
        '': 'отметка снята',
      }[entry.presence],
    )
  if (changes.length)
    notify(
      db,
      entry.student,
      'journal',
      'Запись в журнале',
      l.subject +
        ' · ' +
        l.day.split('-').reverse().join('.') +
        ' · ' +
        changes.join(', '),
      l.cohort,
    )
}
export function remind(db, school, profile, now = Date.now()) {
  if (profile.role === 'admin') return
  const student = profile.role === 'student'
  const query = student
    ? `SELECT h.* FROM homework h LEFT JOIN latest_work w ON w.task=h.id AND w.student=?
 WHERE h.school=? AND h.cohort=? AND h.closed=0 AND h.due>? AND h.due<=? AND h.updated<=?
 AND (w.id IS NULL OR w.status='returned')`
    : `SELECT h.* FROM homework h WHERE h.school=? AND h.teacher=? AND h.closed=0 AND h.due<=?
 AND EXISTS(SELECT 1 FROM latest_work w WHERE w.task=h.id AND w.status='submitted')`
  const rows = db
    .prepare(query)
    .all(
      ...(student
        ? [
            profile.id,
            school,
            profile.cohort,
            now,
            now + 86400000,
            now - 3600000,
          ]
        : [school, profile.id, now]),
    )
  for (const h of rows)
    notify(
      db,
      profile.id,
      'deadline',
      student
        ? 'До сдачи меньше суток'
        : 'Срок сдачи прошёл. Есть работы на проверку',
      h.subject + ' · ' + h.title,
      h.cohort,
      h.id,
      { key: 'deadline:' + h.id + ':' + h.due },
    )
}

export function notifications(app, db) {
  app.get('/api/notifications', (req, res) => {
    const member = req.profile.id
    remind(db, req.school.id, req.profile)
    const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER
    const rows = db
      .prepare(
        'SELECT id,kind,title,message,cohort,task,created,seen,day,student FROM notices WHERE member=? AND id<? ORDER BY id DESC LIMIT 31',
      )
      .all(member, before)
    const unread = db
      .prepare('SELECT COUNT(*) AS n FROM notices WHERE member=? AND seen=0')
      .get(member).n
    res.json({
      items: rows.slice(0, 30),
      more: rows.length > 30,
      unread,
      school: req.school.id,
      member,
    })
  })
  app.post('/api/notifications/read', (req, res) => {
    const { id, through } = req.body
    if (Number.isSafeInteger(through)) {
      db.prepare('UPDATE notices SET seen=1 WHERE member=? AND id<=?').run(
        req.profile.id,
        through,
      )
    } else if (Number.isSafeInteger(id)) {
      db.prepare('UPDATE notices SET seen=1 WHERE member=? AND id=?').run(
        req.profile.id,
        id,
      )
    } else return res.status(400).json({ error: 'Укажите уведомление' })
    res.json(true)
  })
}
