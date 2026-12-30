import type { State } from './model'

type Score = { subject: string; grade: number | null }

export function average(grades: Score[]) {
  if (!grades.length) return null
  return grades.reduce((n, m) => n + (m.grade ?? 0), 0) / grades.length
}

export function summarize(data: Pick<State, 'marks' | 'tasks'>, subject = '') {
  const matches = (item: Score) => !subject || item.subject === subject
  const grades = [
    ...data.marks,
    ...data.tasks.flatMap((t) =>
      t.results.map((r) => ({ subject: t.subject, grade: r.grade })),
    ),
  ].filter((m) => matches(m) && m.grade !== null)
  const visits = data.marks.filter((m) => matches(m) && m.presence)
  const attendance = visits.length
    ? Math.round(
        (visits.filter((m) => m.presence !== 'absent').length * 100) /
          visits.length,
      ) + '%'
    : '—'
  return { grades, attendance, score: average(grades) }
}
