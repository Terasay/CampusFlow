import { useLocale, LocaleProvider, Preferences } from './Locale'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  CalendarDays,
  CalendarArrowDown,
  ClipboardList,
  BookOpen,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Plus,
  ScanLine,
  MapPin,
  UserRound,
  CodeXml,
  Database,
  Network,
  Languages,
  Sigma,
  Workflow,
  X,
  ArrowUpRight,
  Download,
  Users,
  CalendarCheck,
  Clock3,
  Trash2,
} from 'lucide-react'
import '@fontsource-variable/manrope'
import './style.css'
import {
  localTime,
  request,
  shift,
  roles,
  type State,
  type Lesson,
} from './model'
import Editor from './Editor'
import { average, summarize } from './results'
import { downloadCalendar } from './calendar'
import { Book, Journal } from './Journal'

import { Access, ProfilePanel, Manage } from './Access'
import { type Account } from './model'
import {
  AssignmentForm,
  HomeworkBoard,
  TaskDetails,
  teachable,
  taskStatus,
} from './Homework'
import { BellButton, Inbox, useInbox, type Notice } from './Inbox'
import './theme.css'

const pages = ['Расписание', 'Журнал', 'Задания', 'Статистика']
const nav = [CalendarDays, BookOpen, ClipboardList, ChartNoAxesCombined]
const icons = [CodeXml, Database, Network, Languages, Sigma, Workflow]
const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
const initials = (name: string) =>
  name
    .split(' ')
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
function Stats({ data, short = false }: { data: State; short?: boolean }) {
  const { tr, numberLocale } = useLocale()

  const { grades, attendance, score } = summarize(data)
  const formatScore = (n: number | null) =>
    n === null
      ? '—'
      : n.toLocaleString(numberLocale, {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })
  return (
    <div className="panel stats">
      <h2>
        {data.profile.role === 'student'
          ? tr('Мои результаты')
          : data.profile.role === 'teacher'
            ? tr('Мои занятия')
            : tr('По группе')}
      </h2>
      <div className="row">
        <span>{tr('Средний балл')}</span>
        <b>{formatScore(score)}</b>
      </div>
      <div className="row">
        <span>{tr('Посещаемость')}</span>
        <b>{attendance}</b>
      </div>
      <div className="row">
        <span>{tr('Оценок')}</span>
        <b>{grades.length}</b>
      </div>
      {!short && (
        <>
          <h2>{tr('Средний балл по предметам')}</h2>
          {[...new Set(grades.map((m) => m.subject))].map((s) => {
            const value = average(grades.filter((m) => m.subject === s))
            return (
              <div className="row" key={s}>
                <span>{s}</span>
                <meter value={Number(value)} max="100" />
                <b>{formatScore(value)}</b>
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}

function App({ account }: { account: Account }) {
  const { tr, date, stamp, classes, language, errorText } = useLocale()

  const [data, set] = useState<State>()
  const [day, select] = useState('')
  const [page, go] = useState(0)
  const [modal, show] = useState('')
  const [lesson, pick] = useState<Lesson>()
  const [taskId, setTaskId] = useState<number>()
  const [reviewStudent, setReviewStudent] = useState<number>()
  const [alert, warn] = useState('')
  const [notice, notify] = useState('')
  const [now, setNow] = useState(() => localTime(Date.now()))
  const dialog = useRef<HTMLDialogElement>(null)
  const latest = useRef(0)
  const inbox = useInbox(
    data?.profile.role === 'admin' ? undefined : data?.profile.id,
    () => refresh(),
  )
  async function refresh(group = data?.cohort || '') {
    const id = ++latest.current
    try {
      const result = await request('state?group=' + encodeURIComponent(group))
      if (id !== latest.current) return
      if (
        result.school.id !== account.school ||
        result.profile.role !==
          account.schools.find((s) => s.id === account.school)?.role
      ) {
        location.reload()
        return
      }
      set(result)
      select((d) => (!d || d === data?.today ? result.today : d))
      warn('')
      return result as State
    } catch (e) {
      if (id !== latest.current) return
      warn((e as Error).message)
    }
  }
  useEffect(() => {
    refresh()
    const update = () => setNow(localTime(Date.now()))
    const timer = setInterval(update, 15000)
    window.addEventListener('focus', update)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', update)
    }
  }, [])
  const clockDay = now.slice(0, 10)
  useEffect(() => {
    if (data && data.today !== clockDay) refresh()
  }, [clockDay])
  useEffect(() => {
    if (modal) {
      dialog.current?.showModal()
      dialog.current?.scrollTo(0, 0)
    } else dialog.current?.close()
    warn('')
  }, [modal])
  useEffect(() => {
    if (notice) {
      const id = setTimeout(() => notify(''), 3000)
      return () => clearTimeout(id)
    }
  }, [notice])
  if (!data)
    return (
      <main>
        {errorText(alert) || tr('Загрузка…')}
        {alert && (
          <button onClick={() => location.reload()}>{tr('Обновить')}</button>
        )}
      </main>
    )
  const { profile, cohort, today, lessons } = data
  const admin = profile.role === 'admin'
  const student = profile.role === 'student'
  const pending = data.tasks.filter((t) => taskStatus(t, student).active)
  const available = teachable(data)
  function openTask(id: number, studentId?: number) {
    setReviewStudent(studentId)
    setTaskId(id)
    show('Домашнее задание')
  }
  async function visit(n: Notice) {
    const fresh = await refresh(n.cohort)
    if (!fresh) return
    show('')
    if (n.task) {
      go(2)
      openTask(n.task, n.student ?? undefined)
    } else if (n.kind === 'journal') {
      go(1)
    } else {
      go(0)
      if (n.day) select(n.day)
    }
  }
  const week = Array.from({ length: 7 }, (_, i) =>
    shift(day, i - ((new Date(day).getUTCDay() + 6) % 7)),
  )
  const daily = lessons.filter((l) => l.day === day)
  const thisWeek = lessons.filter((l) => week.includes(l.day))
  const next = lessons.find((l) => l.day + 'T' + l.end > now)
  const inProgress = next && next.day + 'T' + next.start <= now
  const open = (l: Lesson, title = 'О паре') => {
    pick(l)
    show(title)
  }
  const done = (msg: string) => {
    show('')
    refresh()
    notify(msg)
  }
  const canGrade =
    lesson &&
    lesson.day <= today &&
    (admin || (profile.role === 'teacher' && profile.name === lesson.teacher))
  return (
    <>
      <header>
        <div className="wrap">
          <div className="brand">
            <img src="/icon.svg" width="38" height="38" alt="" />
            CampusFlow
          </div>
          <nav>
            {pages.map((title, i) => {
              const Icon = nav[i]
              return (
                <button
                  key={title}
                  aria-current={page === i ? 'page' : undefined}
                  className={page === i ? 'active' : ''}
                  onClick={() => go(i)}
                >
                  <Icon />
                  {tr(title)}
                </button>
              )
            })}
          </nav>
          <div className="actions accountButtons">
            <Preferences />
            {!admin && (
              <BellButton
                count={inbox.batch?.unread || 0}
                open={() => {
                  inbox.load()
                  show('Уведомления')
                }}
              />
            )}
            <button
              className="profile"
              aria-label={tr('Профиль') + ' · ' + profile.name}
              onClick={() => show('Профиль')}
            >
              <i>{initials(profile.name)}</i>
              <span>
                {profile.name}
                <small>{tr(roles[profile.role])}</small>
              </span>
              <ChevronsUpDown />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="row heading">
          <div>
            <h1>{page === 2 ? tr('Домашние задания') : tr(pages[page])}</h1>
            <div className="sub">
              <Users />
              {profile.role === 'student' ? (
                cohort
              ) : (
                <select
                  aria-label={tr('Группа')}
                  value={cohort}
                  onChange={(e) => refresh(e.target.value)}
                >
                  {data.groups.map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
              )}
              <span>{data.school.name}</span>
            </div>
          </div>
          {(admin || (page === 2 && available.length > 0)) && (
            <div className="actions">
              {admin && (
                <button onClick={() => show('Управление')}>
                  <Users />
                  {tr('Управление')}
                </button>
              )}
              {page === 2 && available.length > 0 && (
                <button
                  className="primary"
                  onClick={() => {
                    pick(undefined)
                    show('Новое задание')
                  }}
                >
                  <Plus />
                  {tr('Создать задание')}
                </button>
              )}
              {page === 0 && data.instructors.length > 0 && (
                <>
                  <button onClick={() => show('Импорт расписания')}>
                    <ScanLine />
                    {tr('Импорт')}
                  </button>
                  <button
                    className="primary"
                    onClick={() => show('Новая пара')}
                  >
                    <Plus />
                    {tr('Добавить пару')}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
        {alert && !modal && <p role="alert">{errorText(alert)}</p>}
        {admin && data.instructors.length === 0 && (
          <section className="row panel setup">
            <div>
              <h2>{tr('Добавьте первого преподавателя')}</h2>
              <p>
                {tr(
                  'После этого можно составить расписание вручную или загрузить его из файла.',
                )}
              </p>
            </div>
            <button onClick={() => show('Управление')}>
              {tr('Добавить преподавателя')}
            </button>
          </section>
        )}
        {page === 0 ? (
          <div className="layout">
            <div>
              <section className="panel calendar">
                <div className="row">
                  <h2>
                    {date(day, { month: 'long', year: 'numeric' }).replace(
                      ' г.',
                      '',
                    )}
                  </h2>
                  <div className="actions">
                    <button
                      aria-label={tr('Предыдущая неделя')}
                      onClick={() => select(shift(day, -7))}
                    >
                      <ChevronLeft />
                    </button>
                    <button onClick={() => select(today)}>
                      {tr('Сегодня')}
                    </button>
                    <button
                      aria-label={tr('Следующая неделя')}
                      onClick={() => select(shift(day, 7))}
                    >
                      <ChevronRight />
                    </button>
                  </div>
                </div>
                <div className="days">
                  {week.map((d, i) => (
                    <button
                      key={d}
                      title={date(d)}
                      aria-pressed={d === day}
                      aria-current={d === today ? 'date' : undefined}
                      className={
                        d === day ? 'chosen' : d === today ? 'today' : ''
                      }
                      onClick={() => select(d)}
                    >
                      {tr(weekdays[i])}
                      <b>{Number(d.slice(-2))}</b>
                      <div>
                        {lessons
                          .filter((l) => l.day === d)
                          .slice(0, 5)
                          .map((l) => (
                            <em key={l.id} />
                          ))}
                      </div>
                    </button>
                  ))}
                </div>
              </section>
              <div className="row daytitle">
                <h2>
                  {date(day, {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                  })}
                </h2>
                <div className="actions">
                  <span>{classes(daily.length)}</span>
                  {thisWeek.length > 0 && (
                    <button
                      className="weekExport"
                      onClick={() => downloadCalendar(thisWeek)}
                      aria-label={tr('Неделя в календарь') + ' (.ics)'}
                      title={tr('Неделя в календарь')}
                    >
                      <CalendarArrowDown />
                      {tr('Неделя в календарь')}
                    </button>
                  )}
                </div>
              </div>
              {!daily.length && (
                <div className="panel empty">
                  <CalendarCheck />
                  <h2>{tr('На этот день пар нет')}</h2>
                </div>
              )}
              {daily.map((l) => {
                const index =
                  Math.max(0, data.subjects.indexOf(l.subject)) % icons.length
                const Icon = icons[index]
                return (
                  <button className="lesson" key={l.id} onClick={() => open(l)}>
                    <div className="time">
                      {l.start}
                      <small>{l.end}</small>
                    </div>
                    <div
                      className={
                        inProgress && l.id === next.id
                          ? 'panel course current'
                          : 'panel course'
                      }
                    >
                      <i className={'c' + index}>
                        <Icon />
                      </i>
                      <div className="desc">
                        <b>{l.subject}</b>
                        <small>
                          <UserRound />
                          {l.teacher}
                          <MapPin />
                          {tr('Ауд.')} {l.room}
                        </small>
                      </div>
                      <span>
                        {tr(
                          inProgress && next.id === l.id
                            ? 'Идёт сейчас'
                            : l.kind,
                        )}
                      </span>
                      <ChevronRight />
                    </div>
                  </button>
                )
              })}
            </div>
            <aside>
              {next && (
                <button
                  className="hero"
                  onClick={() => {
                    select(next.day)
                    open(next)
                  }}
                >
                  <div className="row">
                    <span>
                      <Clock3 />
                      {tr(inProgress ? 'Идёт сейчас' : 'Ближайшая пара')}
                    </span>
                    <ArrowUpRight />
                  </div>
                  <h2>{next.subject}</h2>
                  <b>
                    {next.day === today
                      ? tr('Сегодня')
                      : next.day === shift(today, 1)
                        ? tr('Завтра')
                        : date(next.day)}{' '}
                    · {next.start} – {next.end}
                  </b>
                  <small>
                    <MapPin />
                    {tr('Аудитория')} {next.room}
                  </small>
                </button>
              )}
              {!!pending.length && (
                <section className="panel quicktasks">
                  <h2>
                    {student ? tr('К сдаче') : tr('На проверку')} ·{' '}
                    {pending.length}
                  </h2>
                  {pending.slice(0, 3).map((t) => (
                    <button key={t.id} onClick={() => openTask(t.id)}>
                      <span>
                        {t.title}
                        <small>{student ? stamp(t.due) : t.subject}</small>
                      </span>
                      <ChevronRight />
                    </button>
                  ))}
                </section>
              )}
              <Stats data={data} short />
              {admin && (
                <a
                  className="export"
                  href={
                    '/api/export?lang=' +
                    language +
                    '&group=' +
                    encodeURIComponent(cohort)
                  }
                >
                  <Download />
                  {tr('Расписание в Excel')}
                </a>
              )}
            </aside>
          </div>
        ) : page === 1 ? (
          <Journal
            key={cohort}
            data={data}
            openTask={openTask}
            open={(l) => open(l, 'Журнал пары')}
          />
        ) : page === 2 ? (
          <HomeworkBoard key={cohort} data={data} open={openTask} />
        ) : (
          <Stats data={data} />
        )}
      </main>
      {notice && <div role="status">{tr(notice)}</div>}
      <dialog
        ref={dialog}
        aria-labelledby="dialogTitle"
        onCancel={() => show('')}
      >
        <div className="row modalhead">
          <h2 id="dialogTitle">{tr(modal)}</h2>
          <button aria-label={tr('Закрыть')} onClick={() => show('')}>
            <X />
          </button>
        </div>
        {modal === 'Профиль' && <ProfilePanel account={account} />}
        {modal === 'Уведомления' && <Inbox inbox={inbox} visit={visit} />}
        {modal === 'Новое задание' && (
          <AssignmentForm
            data={data}
            lesson={lesson?.id}
            done={(msg) => {
              go(2)
              done(msg)
            }}
          />
        )}
        {modal === 'Домашнее задание' && taskId && (
          <TaskDetails
            key={taskId}
            id={taskId}
            reviewStudent={reviewStudent}
            data={data}
            done={done}
          />
        )}
        {modal === 'Управление' && (
          <Manage
            data={data}
            refresh={async (group) => {
              await refresh(group)
            }}
          />
        )}
        {(modal === 'Новая пара' ||
          modal === 'Импорт расписания' ||
          modal === 'Перенести пару') && (
          <Editor
            existing={modal === 'Перенести пару' ? lesson : undefined}
            data={data}
            day={day}
            upload={modal === 'Импорт расписания'}
            done={(d) => {
              select(d)
              done('Расписание опубликовано')
            }}
          />
        )}
        {lesson && modal === 'Журнал пары' && (
          <Book
            lesson={lesson}
            data={data}
            done={() => done('Журнал сохранён')}
          />
        )}
        {lesson && modal === 'О паре' && (
          <>
            <h2>{lesson.subject}</h2>
            <p>
              {date(lesson.day)} · {lesson.start} – {lesson.end} ·{' '}
              {tr(lesson.kind)}
            </p>
            <p>
              {lesson.teacher} {tr('· Ауд.')} {lesson.room} · {lesson.cohort}
            </p>
            {data.tasks
              .filter((t) => t.lesson === lesson.id)
              .map((t) => (
                <button
                  key={t.id}
                  className="worklink"
                  onClick={() => openTask(t.id)}
                >
                  <ClipboardList />
                  {t.title}
                  <ChevronRight />
                </button>
              ))}
            <div className="row" style={{ flexWrap: 'wrap' }}>
              {available.some((l) => l.id === lesson.id) && (
                <button onClick={() => show('Новое задание')}>
                  <Plus />
                  {tr('Задание')}
                </button>
              )}
              {admin && (
                <>
                  <button onClick={() => show('Перенести пару')}>
                    {tr('Изменить')}
                  </button>
                  <button onClick={() => show('Удалить пару?')}>
                    <Trash2 />
                    {tr('Удалить')}
                  </button>
                </>
              )}
              {canGrade && (
                <button className="primary" onClick={() => show('Журнал пары')}>
                  {tr('Открыть журнал')}
                </button>
              )}
            </div>
          </>
        )}
        {lesson && modal === 'Удалить пару?' && (
          <>
            {data.tasks.some((t) => t.lesson === lesson.id) && (
              <p>{tr('Задания и ответы останутся в разделе «Задания».')}</p>
            )}
            <p>
              {lesson.subject} · {date(lesson.day)} · {lesson.start}
            </p>
            <button
              onClick={async () => {
                try {
                  await request('lessons/' + lesson.id, undefined, 'DELETE')
                  done('Пара удалена')
                } catch (e) {
                  warn((e as Error).message)
                }
              }}
            >
              {tr('Подтвердить удаление')}
            </button>
          </>
        )}
        {alert && <p role="alert">{errorText(alert)}</p>}
      </dialog>
    </>
  )
}
createRoot(document.getElementById('root')!).render(
  <LocaleProvider>
    <Access>{(account) => <App account={account} />}</Access>
  </LocaleProvider>,
)
