import { useEffect, useRef, useState } from 'react'
import {
  CalendarArrowDown,
  FileImage,
  ScanLine,
  X,
  Plus,
  Trash2,
  ShieldCheck,
} from 'lucide-react'
import { localTime } from './model'
import { type Slot, downloadCalendar, scheduleIssue } from './calendar'
import { useLocale } from './Locale'
import example from '../examples/timetable.png?url'

export default function Scanner({ close }: { close: () => void }) {
  const { tr, language, errorText } = useLocale()
  const dialog = useRef<HTMLDialogElement>(null)
  const [day, setDay] = useState(localTime(Date.now()).slice(0, 10))
  const [rows, setRows] = useState<Slot[]>([])
  const [image, setImage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [raw, setRaw] = useState('')
  const issue = !/^\d{4}-\d{2}-\d{2}$/.test(day)
    ? 'Выберите дату занятий.'
    : scheduleIssue(rows)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(
    () => () => {
      if (image) URL.revokeObjectURL(image)
    },
    [image],
  )

  async function load(file?: File) {
    setBusy(true)
    setError('')
    setProgress(0)
    try {
      if (file && !['image/png', 'image/jpeg'].includes(file.type))
        throw Error('Выберите изображение JPG или PNG.')
      if (file && file.size > 8 * 1024 * 1024)
        throw Error('Максимальный размер — 8 МБ')
      const photo =
        file ??
        new File([await (await fetch(example)).blob()], 'timetable.png', {
          type: 'image/png',
        })
      if (!dialog.current) return
      setImage(URL.createObjectURL(photo))
      setRows([])
      setRaw('')
      const { scan } = await import('./scan')
      const result = await scan(
        photo,
        file ? [] : ['Dana Kim'],
        language,
        setProgress,
      )
      setRaw(result.text)
      if (result.rows.length > 100) throw Error('Загрузите до 100 пар за раз')
      setRows(result.rows)
      if (!result.rows.length)
        setError('Время пар не найдено. Можно добавить строки вручную.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      className="scanner"
      aria-labelledby="scanTitle"
      ref={dialog}
      onCancel={close}
    >
      <div className="row modalhead">
        <h2 id="scanTitle">{tr('Расписание по фото')}</h2>
        <button aria-label={tr('Закрыть')} onClick={close}>
          <X />
        </button>
      </div>
      <div className="scanActions">
        <label className="primary">
          <FileImage />
          {tr('Выбрать фото')}
          <input
            type="file"
            disabled={busy}
            accept="image/jpeg,image/png"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) load(file)
              e.target.value = ''
            }}
          />
        </label>
        <button disabled={busy} onClick={() => load()}>
          <ScanLine />
          {tr('Проверить на примере')}
        </button>
      </div>
      {!image && (
        <>
          <p>
            {tr(
              'Снимите расписание на один день. В каждой строке должны быть время начала и конца пары.',
            )}
          </p>
          <img className="preview" src={example} alt={tr('Фото расписания')} />
          <small>{tr('JPG, PNG · до 8 МБ')}</small>
        </>
      )}
      {image && (
        <img className="preview" src={image} alt={tr('Фото расписания')} />
      )}
      {busy && (
        <div className="row scanProgress" aria-live="polite">
          {tr('Распознаём текст…')}
          <progress max={1} value={progress || undefined} />
        </div>
      )}
      {raw && (
        <details>
          <summary>{tr('Распознанный текст')}</summary>
          <pre>{raw}</pre>
        </details>
      )}
      {!!rows.length && (
        <>
          <p>
            {tr(
              'Сверьте пары с фото, выберите дату и откройте скачанный файл в календаре.',
            )}
          </p>
          <label>
            {tr('Дата занятий')} · UTC+5
            <input
              type="date"
              max="9999-12-31"
              value={day}
              onChange={(e) => setDay(e.target.value)}
            />
          </label>
        </>
      )}
      {rows.map((row, i) => {
        function field(k: keyof Slot, name: string, type = 'text') {
          return (
            <label>
              {tr(name)}
              <input
                value={row[k]}
                maxLength={160}
                type={type}
                onChange={(e) => {
                  setRows(
                    rows.map((item, index) =>
                      index === i ? { ...item, [k]: e.target.value } : item,
                    ),
                  )
                  setError('')
                }}
              />
            </label>
          )
        }
        return (
          <section className="fields" key={i}>
            <div className="row">
              <b>
                {tr('Пара')} {i + 1}
              </b>
              <button
                disabled={busy}
                aria-label={tr('Убрать строку')}
                onClick={() => setRows(rows.filter((_, j) => i !== j))}
              >
                <Trash2 />
              </button>
            </div>
            <div className="triple">
              {field('subject', 'Предмет')}
              {field('start', 'Начало', 'time')}
              {field('end', 'Конец', 'time')}
            </div>
            <div className="double">
              {field('teacher', 'Преподаватель')}
              {field('room', 'Аудитория')}
            </div>
          </section>
        )
      })}
      <footer>
        {error && <p role="alert">{errorText(error)}</p>}
        {rows.length > 0 && issue && <p role="alert">{tr(issue)}</p>}
        <div className="row">
          <button
            disabled={busy || rows.length >= 100}
            onClick={() => {
              setRows([
                ...rows,
                { subject: '', teacher: '', room: '', start: '', end: '' },
              ])
              setError('')
              requestAnimationFrame(() =>
                dialog.current
                  ?.querySelector<HTMLInputElement>(
                    'section:last-of-type input',
                  )
                  ?.focus(),
              )
            }}
          >
            <Plus />
            {tr('Строка')}
          </button>
          {rows.length > 0 && (
            <button
              className="primary"
              disabled={!!issue || busy}
              onClick={() =>
                downloadCalendar(rows.map((row) => ({ ...row, day })))
              }
            >
              <CalendarArrowDown />
              {tr('Скачать календарь')} · .ics
            </button>
          )}
        </div>
        <small>
          <ShieldCheck />
          {tr(
            'Снимок обрабатывается на этом устройстве. В базу колледжа ничего не добавится.',
          )}
        </small>
      </footer>
    </dialog>
  )
}
