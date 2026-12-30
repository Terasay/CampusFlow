export function readLines(text: string, instructors: string[]) {
  const teachers = [...instructors].sort((a, b) => b.length - a.length)
  return text.split(/\r?\n/).flatMap((line) => {
    const match = line
      .replace(/\s+/g, ' ')
      .match(
        /(?:^|[^\d])(\d{1,2})\s*[:.]\s*(\d\d)[\s–—−|\-]+(\d{1,2})\s*[:.]\s*(\d\d)(?!\d)\s*(.*)/,
      )
    if (!match) return []
    const [, a, b, c, d, rest] = match
    const details = rest.replace(/^[|\s]+|[|\s]+$/g, '')
    const room = details.match(
      /(?:^|[\s|])(?:(?:ауд(?:итория)?|каб(?:инет)?|rm|room)\.?\s*|(?=\d{2}))(\d{1,4}[\p{L}]?)$/iu,
    )
    const label = details.slice(0, room?.index).replace(/[|\s]+$/g, '')
    const lower = label.toLowerCase()
    const teacher = teachers.find((name) => {
      return (
        lower.endsWith(name.toLowerCase()) &&
        /[\s|]/.test(lower.at(-name.length - 1) ?? ' ')
      )
    })
    const parts = label.split(/\s*\|\s*/).filter(Boolean)
    const subject = teacher
      ? label.slice(0, -teacher.length)
      : !teachers.length && parts.length === 2
        ? parts[0]
        : label
    return [
      {
        start: a.padStart(2, '0') + ':' + b,
        end: c.padStart(2, '0') + ':' + d,
        subject: subject.replace(/[|\s]+$/g, ''),
        room: room?.[1] ?? '',
        teacher:
          teacher ?? (!teachers.length && parts.length === 2 ? parts[1] : ''),
      },
    ]
  })
}
