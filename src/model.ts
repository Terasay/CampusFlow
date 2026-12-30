export type Row = {
  day: string
  start: string
  end: string
  subject: string
  room: string
  teacher: string
  kind: string
  cohort: string
}
export type Lesson = Row & { id: number }
export type Profile = {
  role: 'student' | 'teacher' | 'admin'
  name: string
  cohort?: string
  id?: number
}
export type Entry = { student: number; presence: string; grade: number | null }
export type State = {
  today: string
  profile: Profile
  profiles: Profile[]
  groups: string[]
  cohort: string
  subjects: string[]
  instructors: string[]
  kinds: string[]
  students: { id: number; name: string }[]
  lessons: Lesson[]
  marks: (Entry & { lesson: number; subject: string; day: string })[]
}
export const roles = {
  student: 'Студент',
  teacher: 'Преподаватель',
  admin: 'Администратор',
}
export const presence: Record<string, string> = {
  '': 'Нет отметки',
  present: 'Был на паре',
  late: 'Опоздание',
  absent: 'Пропуск',
}
export const shift = (d: string, i: number) =>
  new Date(Date.parse(d) + 86400000 * i).toISOString().slice(0, 10)
export const date = (
  d: string,
  format: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' },
) => new Date(d).toLocaleDateString('ru-RU', { timeZone: 'UTC', ...format })
export async function request(
  url: string,
  body?: unknown,
  method = body ? 'POST' : 'GET',
) {
  const file = body instanceof File
  const res = await fetch('/api/' + url, {
    method,
    headers: {
      'x-campus': '1',
      'Content-Type': file ? 'application/octet-stream' : 'application/json',
    },
    body: file ? body : JSON.stringify(body),
  })
  const result = await res.json()
  if (!res.ok) throw Error(result.error)
  return result
}
