import ExcelJS from 'exceljs'
import { createWorker, PSM } from 'tesseract.js'
import { resolve } from 'node:path'
import { kinds, requireValid } from './db.mjs'

export function readLines(text, instructors) {
  return text.split(/\r?\n/).flatMap((line) => {
    const match = line.match(
      /(\d{1,2})[:.](\d\d)\s*[-–—| ]+\s*(\d{1,2})[:.](\d\d)\s*(.*)/,
    )
    if (!match) return []
    const [, a, b, c, d, rest] = match
    const teacher = instructors.find((t) =>
      rest.toLowerCase().includes(t.toLowerCase()),
    )
    const room = rest.match(/(?:ауд\.?\s*)?(\d{2,4}[а-я]?)\s*$/i)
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

let busy = false
export async function scan(image, instructors) {
  requireValid(!busy, 'Распознавание уже идёт', 409)
  busy = true
  let worker
  try {
    const { copyFile, mkdir } = await import('node:fs/promises')
    const langPath = resolve('data/ocr')
    await mkdir(langPath, { recursive: true })
    for (const code of ['rus', 'eng']) {
      const file = code + '.traineddata.gz'
      await copyFile(
        resolve(
          'node_modules/@tesseract.js-data',
          code,
          '4.0.0_best_int',
          file,
        ),
        resolve(langPath, file),
      )
    }
    worker = await createWorker('rus+eng', 1, {
      langPath,
      cacheMethod: 'none',
      errorHandler: () => {},
    })
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
    const { data } = await worker.recognize(image)
    return { text: data.text, rows: readLines(data.text, instructors) }
  } finally {
    busy = false
    await worker?.terminate()
  }
}

export async function spreadsheet(rows) {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Расписание')
  sheet.columns = [
    'Дата',
    'Начало',
    'Конец',
    'Дисциплина',
    'Преподаватель',
    'Аудитория',
    'Тип',
  ].map((header, i) => ({ header, width: [16, 12, 12, 32, 28, 16, 20][i] }))
  sheet.getRow(1).font = { bold: true, color: { argb: 'FF4657CE' } }
  for (const r of rows)
    sheet.addRow([r.day, r.start, r.end, r.subject, r.teacher, r.room, r.kind])
  return workbook.xlsx.writeBuffer()
}
export async function parseSheet(buffer) {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(buffer)
  const sheet = workbook.worksheets[0]
  const rows = []
  sheet.eachRow((row, n) => {
    if (n === 1) return
    const [day, start, end, subject, teacher, room, kind] = Array.from(
      { length: 7 },
      (_, i) => {
        const cell = row.getCell(i + 1)
        return cell.value instanceof Date
          ? cell.value.toISOString().slice(...(i === 0 ? [0, 10] : [11, 16]))
          : cell.text.trim()
      },
    )
    rows.push({
      day,
      start,
      end,
      subject,
      teacher,
      room,
      kind: kind || kinds[0],
    })
  })
  return { rows }
}
