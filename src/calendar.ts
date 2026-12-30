export type Slot = {
  start: string
  end: string
  subject: string
  room: string
  teacher: string
}

const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/

export function scheduleIssue(slots: Slot[]) {
  const ordered = [...slots].sort((a, b) => a.start.localeCompare(b.start))
  for (const [i, item] of ordered.entries()) {
    if (
      !item.subject.trim() ||
      !clock.test(item.start) ||
      !clock.test(item.end)
    )
      return 'Заполните предмет и время каждой пары.'
    if (item.start >= item.end) return 'Конец пары должен быть позже начала.'
    if (i && item.start < ordered[i - 1].end)
      return 'Пары пересекаются. Проверьте время.'
  }
  return ''
}

const utf8 = new TextEncoder()
function line(text: string) {
  let count = 0
  let result = ''
  for (const c of text) {
    const bytes = utf8.encode(c).length
    if (count + bytes > 75) {
      result += '\r\n '
      count = 1
    }
    count += bytes
    result += c
  }
  return result
}

function escapeText(text: string) {
  return text
    .trim()
    .replace(/[\\,;]/g, '\\$&')
    .replace(/\r\n?|\n/g, '\\n')
}

const utc = (time: Date) =>
  time.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'

export function calendar(slots: (Slot & { day: string })[], now = new Date()) {
  const entries = slots.flatMap((slot, index) => {
    const at = (time: string) =>
      utc(new Date(slot.day + 'T' + time + ':00+05:00'))
    return [
      'BEGIN:VEVENT',
      'UID:' + now.getTime() + '-' + index + '@campusflow',
      'DTSTAMP:' + utc(now),
      'DTSTART:' + at(slot.start),
      'DTEND:' + at(slot.end),
      'SUMMARY:' + escapeText(slot.subject),
      ...(slot.room.trim() ? ['LOCATION:' + escapeText(slot.room)] : []),
      ...(slot.teacher.trim()
        ? ['DESCRIPTION:' + escapeText(slot.teacher)]
        : []),
      'END:VEVENT',
    ]
  })
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CampusFlow//Timetable//EN',
    ...entries,
    'END:VCALENDAR',
    '',
  ]
    .map(line)
    .join('\r\n')
}

export function downloadCalendar(slots: (Slot & { day: string })[]) {
  const url = URL.createObjectURL(
    new Blob([calendar(slots)], { type: 'text/calendar;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = 'CampusFlow-' + slots[0].day + '.ics'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
