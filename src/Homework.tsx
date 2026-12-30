import { useState, useEffect, type FormEvent } from 'react'
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  FileText,
  Paperclip,
  PenLine,
  Send,
  SquareCheckBig,
  Undo2,
  Users,
} from 'lucide-react'
import {
  date,
  localTime,
  request,
  stamp,
  type Details,
  type Homework,
  type State,
  type Task,
  type Work,
} from './model'
import './homework.css'

type Open = (id: number) => void
type Saved = (message: string) => void

export function teachable(data: State) {
  return data.lessons.filter(
    (l) =>
      data.instructors.includes(l.teacher) &&
      (data.profile.role === 'admin' ||
        (data.profile.role === 'teacher' && l.teacher === data.profile.name)),
  )
}

export function taskStatus(t: Task, student: boolean, now = Date.now()) {
  const mine = t.results[0]
  if (student && mine?.status === 'graded')
    return { label: mine.grade + ' / 100', tone: 'green', active: false }
  if (student && mine?.status === 'submitted')
    return { label: 'На проверке', tone: 'blue', active: false }
  const waiting = t.results.filter((r) => r.status === 'submitted').length
  if (!student && waiting)
    return { label: 'Проверить · ' + waiting, tone: 'blue', active: true }
  if (t.closed) return { label: 'Приём закрыт', tone: 'grey', active: false }
  if (student && mine?.status === 'returned')
    return { label: 'На доработку', tone: 'orange', active: true }
  if (t.due <= now)
    return {
      label: student ? 'Просрочено' : 'Срок прошёл',
      tone: student ? 'red' : 'grey',
      active: student,
    }
  return {
    label: student ? 'Нужно сдать' : 'Приём открыт',
    tone: 'blue',
    active: student,
  }
}

export function HomeworkBoard({ data, open }: { data: State; open: Open }) {
  const [filter, choose] = useState('Все')
  const [subject, select] = useState('')
  const student = data.profile.role === 'student'
  const tasks = data.tasks.filter((t) => !subject || subject === t.subject)
  const active = student ? 'К сдаче' : 'На проверку'
  const results = tasks.filter(
    (t) =>
      filter === 'Все' ||
      (filter === active
        ? taskStatus(t, student).active
        : student
          ? t.results[0]?.status === 'graded'
          : !!t.closed),
  )
  const subjects = [...new Set(data.tasks.map((t) => t.subject))]
  const priority = tasks.filter((t) => taskStatus(t, student).active)
  return (
    <div className="layout homework">
      <div>
        <div className="row taskfilters">
          <div className="segments">
            {['Все', active, student ? 'Оценено' : 'Закрытые'].map((f) => (
              <button
                key={f}
                aria-pressed={filter === f}
                onClick={() => choose(f)}
              >
                {f}
              </button>
            ))}
          </div>
          {subjects.length > 0 && (
            <select
              aria-label="Предмет"
              value={subject}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">Все предметы</option>
              {subjects.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}
        </div>
        {!results.length && (
          <div className="panel empty">
            <SquareCheckBig />
            <h2>
              {data.tasks.length
                ? 'Подходящих заданий нет'
                : 'Заданий пока нет'}
            </h2>
            <p>
              {data.tasks.length
                ? 'Выберите другой предмет или статус.'
                : student
                  ? 'Здесь появятся задания от преподавателей.'
                  : teachable(data).length
                    ? 'Нажмите «Создать задание» и выберите пару.'
                    : 'Сначала нужна пара в расписании этой группы.'}
            </p>
          </div>
        )}
        {results.map((t) => {
          const { tone, label } = taskStatus(t, student)
          return (
            <button
              key={t.id}
              className="panel taskcard"
              onClick={() => open(t.id)}
            >
              <div className="row">
                <span className="discipline">
                  <FileText />
                  {t.subject}
                </span>
                <span className={'pill ' + tone}>{label}</span>
              </div>
              <b>{t.title}</b>
              <p>{t.description}</p>
              <div className="row taskmeta">
                <span>
                  <CalendarClock />
                  До {stamp(t.due)}
                </span>
                <span>
                  {student ? (
                    t.instructor
                  ) : (
                    <>
                      <Users />
                      Сдано · {t.results.length}
                    </>
                  )}
                </span>
                <ChevronRight />
              </div>
            </button>
          )
        })}
      </div>
      <aside>
        <section className="panel workload">
          <h2>{student ? 'Мои задания' : 'Работы группы'}</h2>
          <div className="worknumbers">
            <span>
              <b>
                {student
                  ? priority.length
                  : tasks
                      .flatMap((t) => t.results)
                      .filter((r) => r.status === 'submitted').length}
              </b>
              {active}
            </span>
            <span>
              <b>
                {
                  tasks
                    .flatMap((t) => t.results)
                    .filter((r) => r.status === 'graded').length
                }
              </b>
              Оценено
            </span>
          </div>
          <p>Время указано по Астане (UTC+5).</p>
        </section>
        {!!priority.length && (
          <section className="panel quicktasks">
            <h2>{student ? 'Ближайшие сроки' : 'Ждут проверки'}</h2>
            {priority.slice(0, 4).map((t) => (
              <button key={t.id} onClick={() => open(t.id)}>
                <span>
                  {t.title}
                  <small>{student ? stamp(t.due) : t.subject}</small>
                </span>
                <ArrowRight />
              </button>
            ))}
          </section>
        )}
      </aside>
    </div>
  )
}

function FileField() {
  return (
    <label className="uploadwork">
      Прикрепить файл
      <input
        name="file"
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,.docx,.pptx,.xlsx,.txt"
      />
      <small>PDF, JPG, PNG, DOCX, PPTX, XLSX или TXT до 5 МБ</small>
    </label>
  )
}

async function fileOf(form: FormData) {
  const file = form.get('file')
  if (!(file instanceof File) || !file.name) return
  if (!file.size || file.size > 5 * 1024 * 1024)
    throw Error('Выберите непустой файл до 5 МБ')
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(Error('Ошибка чтения файла'))
    reader.readAsDataURL(file)
  })
  return { name: file.name, data }
}

function useSubmit() {
  const [error, report] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(
    e: FormEvent<HTMLFormElement>,
    action: (form: FormData) => Promise<void>,
  ) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    if (busy) return
    setBusy(true)
    report('')
    try {
      await action(form)
    } catch (e) {
      report((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return { submit, busy, error: error && <p role="alert">{error}</p> }
}

export function AssignmentForm({
  data,
  lesson,
  details,
  done,
}: {
  data: State
  lesson?: number
  details?: Details
  done: Saved
}) {
  const { busy, error, submit } = useSubmit()
  const task = details?.task
  const lessons = teachable(data).sort(
    (a, b) =>
      Math.abs(Date.parse(a.day) - Date.parse(data.today)) -
      Math.abs(Date.parse(b.day) - Date.parse(data.today)),
  )
  const deadline = task
    ? localTime(task.due)
    : localTime(Date.now() + 7 * 86400000).slice(0, 10) + 'T23:59'
  return (
    <form
      className="stack homework"
      onSubmit={(e) =>
        submit(e, async (form) => {
          const due = Date.parse(form.get('due') + '+05:00')
          await request(
            task ? 'homework/' + task.id : 'homework',
            {
              lesson: Number(form.get('lesson')),
              title: form.get('title'),
              description: form.get('description'),
              due,
              version: task?.version,
              closed: form.has('closed'),
              removeFile: form.has('removeFile'),
              file: await fileOf(form),
            },
            task ? 'PUT' : 'POST',
          )
          done(task ? 'Задание обновлено' : 'Задание опубликовано')
        })
      }
    >
      {task ? (
        <p>
          {task.subject} · {task.cohort} · {task.instructor}
        </p>
      ) : (
        <label>
          Пара · {data.cohort}
          <select name="lesson" defaultValue={lesson ?? ''} required>
            <option value="">Выберите занятие</option>
            {lessons.map((l) => (
              <option key={l.id} value={l.id}>
                {date(l.day)} · {l.start} · {l.subject} · {l.teacher}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Название
        <input
          name="title"
          maxLength={120}
          defaultValue={task?.title}
          placeholder="Например, задача о движении"
          required
        />
      </label>
      <label>
        Условие
        <textarea
          name="description"
          rows={5}
          maxLength={8000}
          defaultValue={task?.description}
          placeholder="Что нужно сделать и в каком виде сдать работу"
          required
        />
      </label>
      <label>
        Срок сдачи по Астане (UTC+5)
        <input
          name="due"
          type="datetime-local"
          defaultValue={deadline}
          required
        />
      </label>
      {details?.file && (
        <label className="checkline">
          <input type="checkbox" name="removeFile" />
          Удалить файл «{details.file.name}»
        </label>
      )}
      <FileField />
      {task && (
        <label className="checkline">
          <input type="checkbox" name="closed" defaultChecked={!!task.closed} />
          Закрыть приём работ
        </label>
      )}
      <p>
        После срока можно сдать с опозданием, пока преподаватель не закроет
        приём.
      </p>
      {error}
      <button className="primary" disabled={busy}>
        {task ? 'Сохранить изменения' : 'Опубликовать'}
        <Send />
      </button>
    </form>
  )
}

function Attachment({
  task,
  id,
  name,
}: {
  task: number
  id: number
  name: string
}) {
  return (
    <a
      className="workfile"
      href={'/api/homework/' + task + '/files/' + id}
      download
    >
      <Paperclip />
      {name}
    </a>
  )
}
function Answer({ task, work }: { task: Homework; work: Work }) {
  return (
    <article className="response">
      <div className="row">
        <b>{work.name}</b>
        <small>{stamp(work.submitted)}</small>
      </div>
      {work.submitted > task.due && (
        <span className="pill orange">С опозданием</span>
      )}
      {work.answer && <p className="prose">{work.answer}</p>}
      {work.attachment && work.filename && (
        <Attachment task={task.id} id={work.attachment} name={work.filename} />
      )}
      {work.status !== 'submitted' && (
        <div className="feedback">
          <b>
            {work.status === 'graded'
              ? 'Оценка · ' + work.grade + ' / 100'
              : 'Вернули на доработку'}
          </b>
          {work.feedback && <p className="prose">{work.feedback}</p>}
        </div>
      )}
    </article>
  )
}
function StudentForm({
  task,
  work,
  done,
}: {
  task: Homework
  work?: Work
  done: Saved
}) {
  const { busy, error, submit } = useSubmit()
  if (work?.status === 'graded') return null
  if (work?.status === 'submitted')
    return (
      <p className="info">
        Ответ отправлен. Преподаватель ещё не проверил работу.
      </p>
    )
  if (task.closed)
    return <p className="info">Преподаватель закрыл приём работ.</p>
  return (
    <form
      className="stack"
      onSubmit={(e) =>
        submit(e, async (form) => {
          await request('homework/' + task.id + '/submit', {
            answer: form.get('answer'),
            version: task.version,
            previous: work?.id,
            file: await fileOf(form),
          })
          done('Работа отправлена')
        })
      }
    >
      <label>
        {work ? 'Исправленный ответ' : 'Мой ответ'}
        <textarea
          name="answer"
          rows={5}
          maxLength={12000}
          defaultValue={work?.answer}
          placeholder="Напишите ответ или прикрепите файл"
        />
      </label>
      <FileField />
      {task.due <= Date.now() && (
        <p className="info">
          Срок прошёл. Ответ будет отмечен как сданный с опозданием.
        </p>
      )}
      {error}
      <button className="primary" disabled={busy}>
        <Send />
        {work ? 'Сдать повторно' : 'Сдать работу'}
      </button>
    </form>
  )
}
function Review({
  task,
  work,
  done,
}: {
  task: Homework
  work: Work
  done: Saved
}) {
  const [returning, setReturn] = useState(false)
  const { busy, error, submit } = useSubmit()
  if (work.status === 'returned') return <p>Ожидается новая версия работы.</p>
  return (
    <form
      className="stack"
      onSubmit={(e) =>
        submit(e, async (form) => {
          await request('homework/' + task.id + '/review', {
            work: work.id,
            version: task.version,
            reviewed: work.reviewed,
            status: returning ? 'returned' : 'graded',
            grade: returning ? null : Number(form.get('grade')),
            feedback: form.get('feedback'),
          })
          done(
            returning ? 'Работа возвращена на доработку' : 'Оценка сохранена',
          )
        })
      }
    >
      <div className="segments">
        <button
          type="button"
          aria-pressed={!returning}
          onClick={() => setReturn(false)}
        >
          Оценить
        </button>
        <button
          type="button"
          aria-pressed={returning}
          disabled={!!task.closed}
          onClick={() => setReturn(true)}
        >
          На доработку
        </button>
      </div>
      {!returning && (
        <label>
          Балл из 100
          <input
            type="number"
            name="grade"
            min={0}
            max={100}
            required
            defaultValue={work.grade ?? ''}
          />
        </label>
      )}
      <label>
        Комментарий преподавателя
        <textarea
          name="feedback"
          rows={3}
          maxLength={4000}
          required={returning}
          defaultValue={work.feedback || ''}
          placeholder={
            returning ? 'Укажите, что исправить' : 'Обратная связь по работе'
          }
        />
      </label>
      {error}
      <button className="primary" disabled={busy}>
        {returning ? (
          <>
            <Undo2 />
            Вернуть работу
          </>
        ) : (
          <>
            <CheckCircle2 />
            Сохранить оценку
          </>
        )}
      </button>
    </form>
  )
}

export function TaskDetails({
  id,
  data,
  done,
  reviewStudent,
}: {
  id: number
  data: State
  done: Saved
  reviewStudent?: number
}) {
  const [details, set] = useState<Details>()
  const [error, report] = useState('')
  const [editing, edit] = useState(false)
  const [studentId, choose] = useState<number>()
  useEffect(() => {
    let alive = true
    request('homework/' + id)
      .then((value: Details) => {
        if (!alive) return
        set(value)
        choose(
          reviewStudent ??
            (
              value.history.find((w) => w.status === 'submitted') ||
              value.history[0]
            )?.student,
        )
      })
      .catch((e) => {
        if (alive) report(e.message)
      })
    return () => {
      alive = false
    }
  }, [id, reviewStudent])
  if (error) return <p role="alert">{error}</p>
  if (!details) return <p>Загрузка…</p>
  const { task, file, history } = details
  const student = data.profile.role === 'student'
  const versions = student
    ? history
    : history.filter((w) => w.student === studentId)
  const work = versions[0]
  const roster = new Map(data.students.map((s) => [s.id, s.name]))
  for (const w of history) roster.set(w.student, w.name)
  if (editing)
    return (
      <>
        <button onClick={() => edit(false)}>Назад к заданию</button>
        <AssignmentForm data={data} details={details} done={done} />
      </>
    )
  return (
    <div className="stack homework">
      <div className="row">
        <span className="discipline">
          <FileText />
          {task.subject}
        </span>
        {!student && (
          <button onClick={() => edit(true)}>
            <PenLine />
            Изменить
          </button>
        )}
      </div>
      <div>
        <h2>{task.title}</h2>
        <p>
          {task.cohort} · {task.instructor}
        </p>
      </div>
      <span className="deadline">
        <CalendarClock />
        До {stamp(task.due)} по Астане {task.closed ? ' · Приём закрыт' : ''}
      </span>
      <p className="prose">{task.description}</p>
      {file && <Attachment task={id} {...file} />}
      {!student && (
        <>
          <h2>Работы группы</h2>
          {roster.size ? (
            <div className="roster">
              {[...roster].map(([sid, name]) => {
                const w = history.find((v) => v.student === sid)
                return (
                  <button
                    key={sid}
                    className={'row ' + (sid === studentId ? 'picked' : '')}
                    onClick={() => choose(sid)}
                  >
                    {name}
                    <span
                      className={
                        'pill ' +
                        (!w
                          ? 'grey'
                          : w.status === 'graded'
                            ? 'green'
                            : w.status === 'returned'
                              ? 'orange'
                              : 'blue')
                      }
                    >
                      {!w
                        ? 'Не сдано'
                        : w.status === 'graded'
                          ? w.grade + ' / 100'
                          : w.status === 'returned'
                            ? 'На доработке'
                            : 'Проверить'}
                    </span>
                  </button>
                )
              })}
            </div>
          ) : (
            <p>В группе пока нет студентов.</p>
          )}
        </>
      )}
      {work && <Answer work={work} task={task} />}
      {student ? (
        <StudentForm task={task} work={work} done={done} />
      ) : (
        work && <Review key={work.id} task={task} work={work} done={done} />
      )}
      {versions.length > 1 && (
        <details>
          <summary>Предыдущие версии · {versions.length - 1}</summary>
          {versions.slice(1).map((v) => (
            <Answer key={v.id} work={v} task={task} />
          ))}
        </details>
      )}
    </div>
  )
}
