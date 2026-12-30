import ExcelJS from 'exceljs'
import { createWorker, PSM } from 'tesseract.js'
import { resolve } from 'node:path'
import { kinds, requireValid } from './db.mjs'
import messages from './src/messages.json' with { type: 'json' }

export function sheetText(key, language) {
  return language === 'kk' || language === 'en'
    ? (messages[key]?.[language] ?? key)
    : key
}
const kindNames = new Map(
  kinds.flatMap((kind) =>
    ['ru', 'kk', 'en'].map((lang) => [
      sheetText(kind, lang).toLowerCase(),
      kind,
    ]),
  ),
)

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

let busy = false
export async function scan(image, instructors, language = 'ru') {
  requireValid(!busy, 'Распознавание уже идёт', 409)
  busy = true
  let worker
  try {
    const { copyFile, mkdir } = await import('node:fs/promises')
    const langPath = resolve('data/ocr')
    await mkdir(langPath, { recursive: true })
    const languages =
      language === 'kk'
        ? ['kaz', 'rus', 'eng']
        : language === 'en'
          ? ['eng', 'rus', 'kaz']
          : ['rus', 'eng', 'kaz']
    for (const code of languages) {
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
    worker = await createWorker(languages.join('+'), 1, {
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

export async function spreadsheet(rows, language = 'ru') {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet(sheetText('Расписание', language))
  sheet.columns = [
    'Дата',
    'Начало',
    'Конец',
    'Дисциплина',
    'Преподаватель',
    'Аудитория',
    'Тип',
  ].map((key, i) => ({
    header: sheetText(key, language),
    width: [16, 15, 15, 32, 28, 16, 26][i],
  }))
  sheet.getRow(1).font = { bold: true, color: { argb: 'FF4657CE' } }
  for (const r of rows)
    sheet.addRow([
      r.day,
      r.start,
      r.end,
      r.subject,
      r.teacher,
      r.room,
      sheetText(r.kind, language),
    ])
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
      kind: kindNames.get(kind.toLowerCase()) || kind || kinds[0],
    })
  })
  return { rows }
}
