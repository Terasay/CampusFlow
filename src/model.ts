export type School = {
  id: number
  name: string
  city: string
  role: Profile['role']
}
export type Account = {
  name: string
  email: string
  schools: School[]
  school?: number
}
export type Member = {
  id: number
  name: string
  role: 'teacher' | 'student'
  cohort: string | null
  linked: number
  active: number
  expires: number | null
}
export let schoolId = 0
export function scope(id: number) {
  schoolId = id
}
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
export type Result = {
  student: number
  grade: number | null
  status: 'submitted' | 'returned' | 'graded'
  submitted: number
  reviewed: number | null
}
export type Homework = {
  id: number
  version: number
  cohort: string
  lesson: number | null
  instructor: string
  subject: string
  title: string
  description: string
  due: number
  closed: number
}
export type Task = Homework & { results: Result[] }
export type Work = Result & {
  id: number
  name: string
  answer: string
  feedback: string | null
  attachment: number | null
  filename: string | null
}
export type Details = {
  task: Homework
  file?: { id: number; name: string }
  history: Work[]
}
export const localTime = (ms: number) =>
  new Date(ms + 5 * 3600000).toISOString().slice(0, 16)
export const stamp = (ms: number) => {
  const [day, time] = localTime(ms).split('T')
  return (
    date(day, {
      day: 'numeric',
      month: 'short',
      ...(day.slice(0, 4) !== localTime(Date.now()).slice(0, 4)
        ? { year: 'numeric' }
        : {}),
    }) +
    ' · ' +
    time
  )
}
export type State = {
  today: string
  profile: Profile
  school: School
  members: Member[]
  groups: string[]
  cohort: string
  subjects: string[]
  instructors: string[]
  kinds: string[]
  students: { id: number; name: string }[]
  lessons: Lesson[]
  tasks: Task[]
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
export const sessionEvents =
  typeof BroadcastChannel === 'function'
    ? new BroadcastChannel('campusflow-session')
    : null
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
      'x-school': String(schoolId),
      'Content-Type': file ? 'application/octet-stream' : 'application/json',
    },
    body: file ? body : JSON.stringify(body),
  })
  const result = await res.json()
  if (res.status === 401 && schoolId && url !== 'password') location.reload()
  if (!res.ok) throw Error(result.error)
  if (
    [
      'login',
      'logout',
      'register',
      'recover',
      'password',
      'join',
      'switch',
      'schools',
    ].includes(url)
  ) {
    sessionEvents?.postMessage('changed')
  }
  return result
}
