import { useLocale } from './Locale'
import { summarize } from './results'
import { useState } from 'react'
import { presence, request, type State, type Lesson, type Entry } from './model'

export function Book({
  data,
  lesson,
  done,
}: {
  data: State
  lesson: Lesson
  done: () => void
}) {
  const { tr, date, errorText } = useLocale()

  const [error, setError] = useState('')
  const [entries, set] = useState<Entry[]>(
    data.students.map((s) => {
      const m = data.marks.find(
        (m) => m.lesson === lesson.id && m.student === s.id,
      )
      return {
        student: s.id,
        grade: m?.grade ?? null,
        presence: m?.presence || '',
      }
    }),
  )
  function update(i: number, value: Partial<Entry>) {
    set(entries.map((e, j) => (i === j ? { ...e, ...value } : e)))
  }
  return (
    <>
      <p>
        {lesson.subject} · {date(lesson.day)} · {lesson.start}
      </p>
      {!entries.length && (
        <p>
          {tr(
            'В группе пока нет студентов. Их добавляет администратор в разделе «Управление».',
          )}
        </p>
      )}
      <div className="register">
        <small>{tr('Студент')}</small>
        <small>{tr('Посещение')}</small>
        <small>{tr('Балл / 100')}</small>
      </div>
      {entries.map((e, i) => (
        <div key={e.student} className="register">
          <b>{data.students[i].name}</b>
          <select
            aria-label={tr('Посещение')}
            value={e.presence}
            onChange={(v) => update(i, { presence: v.target.value })}
          >
            {Object.entries(presence).map(([key, v]) => (
              <option key={key} value={key}>
                {tr(v)}
              </option>
            ))}
          </select>
          <input
            aria-label={tr('Балл')}
            type="number"
            min="0"
            max="100"
            placeholder="—"
            value={e.grade ?? ''}
            onChange={(v) =>
              update(i, {
                grade: v.target.value === '' ? null : Number(v.target.value),
              })
            }
          />
        </div>
      ))}
      {error && <p role="alert">{errorText(error)}</p>}
      <footer className="row">
        <button
          onClick={() =>
            set(entries.map((e) => ({ ...e, presence: 'present' })))
          }
        >
          {tr('Все на паре')}
        </button>
        <button
          className="primary"
          onClick={async () => {
            try {
              await request('marks', { lesson: lesson.id, entries })
              done()
            } catch (e) {
              setError((e as Error).message)
            }
          }}
        >
          {tr('Сохранить')}
        </button>
      </footer>
    </>
  )
}

export function Journal({
  data,
  open,
  openTask,
}: {
  data: State
  open: (l: Lesson) => void
  openTask: (id: number) => void
}) {
  const { tr, date, stamp, numberLocale } = useLocale()

  const [subject, choose] = useState('')
  const student = data.profile.role === 'student'
  const all = data.lessons
    .filter(
      (l) =>
        l.day <= data.today &&
        (data.profile.role !== 'teacher' || data.profile.name === l.teacher),
    )
    .reverse()
  const lessons = all.filter((l) => !subject || subject === l.subject)
  const graded = data.tasks.filter((t) =>
    t.results.some((r) => r.grade !== null),
  )
  const { attendance, score, grades } = summarize(data, subject)
  const homework = graded.filter((t) => !subject || subject === t.subject)
  return (
    <>
      <section className={student ? 'panel overview' : 'row journalFilters'}>
        <div className="row">
          <h2>{student ? tr('Мои результаты') : tr('Дисциплина')}</h2>
          <select
            aria-label={tr('Дисциплина')}
            value={subject}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">{tr('Все предметы')}</option>
            {[...new Set([...all, ...graded].map((l) => l.subject))].map(
              (s) => (
                <option key={s}>{s}</option>
              ),
            )}
          </select>
        </div>
        {student && (
          <div className="metrics">
            <div>
              <small>{tr('Средний балл')}</small>
              <b>
                {score === null
                  ? '—'
                  : score.toLocaleString(numberLocale, {
                      maximumFractionDigits: 1,
                    })}
              </b>
            </div>
            <div>
              <small>{tr('Оценок')}</small>
              <b>{grades.length}</b>
            </div>
            <div>
              <small>{tr('Посещаемость')}</small>
              <b>{attendance}</b>
            </div>
          </div>
        )}
      </section>
      {!!homework.length && (
        <section className="panel bookGrades">
          <h2>{tr('Оценки за задания')}</h2>
          {homework.map((t) => (
            <button key={t.id} className="row" onClick={() => openTask(t.id)}>
              <span>
                {t.title}
                <small>
                  {t.subject} · {stamp(t.due)}
                </small>
              </span>
              <strong>
                {student
                  ? t.results[0].grade + ' / 100'
                  : tr('Оценено ·') +
                    ' ' +
                    t.results.filter((r) => r.grade !== null).length}
              </strong>
            </button>
          ))}
        </section>
      )}
      <div className="panel">
        <h2>{student ? tr('Оценки за пары') : tr('Занятия группы')}</h2>
        {!lessons.length && (
          <p className="noLessons">{tr('Здесь появятся прошедшие занятия.')}</p>
        )}
        {lessons.map((l) => {
          const marks = data.marks.filter((m) => m.lesson === l.id)
          const m = marks[0]
          return (
            <div key={l.id} className="record">
              <span>
                {date(l.day)}
                <small>{l.start}</small>
              </span>
              <b>
                {l.subject}
                <small>{l.teacher}</small>
              </b>
              {student ? (
                <span>
                  {tr(presence[m?.presence || ''])}{' '}
                  <strong>{m?.grade ?? '—'}</strong>
                </span>
              ) : (
                <button onClick={() => open(l)}>
                  {tr('Журнал ·')} {marks.length}/{data.students.length}
                </button>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
