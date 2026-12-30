export function readLines(text: string, instructors: string[]) {
  return text.split(/\r?\n/).flatMap((line) => {
    const match = line.match(
      /(\d{1,2})[:.](\d\d)\s*[-–—| ]+\s*(\d{1,2})[:.](\d\d)\s*(.*)/,
    )
    if (!match) return []
    const [, a, b, c, d, rest] = match
    const teacher = instructors.find((t) =>
      rest.toLowerCase().includes(t.toLowerCase()),
    )
    const room = rest.match(
      /(?:(?:ауд(?:итория)?|rm|room)\.?\s*)?(\d{2,4}[\p{L}]?)\s*$/iu,
    )
    let subject = rest.replace(room?.[0] ?? '', '').trim()
    if (teacher)
      subject = subject.slice(
        0,
        subject.toLowerCase().indexOf(teacher.toLowerCase()),
      )
    return [
      {
        start: a.padStart(2, '0') + ':' + b,
        end: c.padStart(2, '0') + ':' + d,
        subject: subject.replace(/^[|\s]+|[|\s]+$/g, ''),
        room: room?.[1] ?? '',
        teacher: teacher ?? '',
      },
    ]
  })
}
