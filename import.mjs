import ExcelJS from 'exceljs/dist/exceljs.min.js'
import { kinds } from './db.mjs'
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
  sheet.getRow(1).font = { bold: true, color: { argb: 'FF104A3E' } }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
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
