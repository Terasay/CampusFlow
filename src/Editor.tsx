import { useState } from 'react'
import { ScanLine, Plus, Trash2, Download } from 'lucide-react'
import { request, type Row, type State } from './model'

export default function Editor({
  data,
  day,
  upload,
  done,
  existing,
}: {
  data: State
  day: string
  upload: boolean
  done: (d: string) => void
  existing?: Row & { id: number }
}) {
  const blank: Row = {
    day,
    cohort: data.cohort,
    subject: '',
    start: '16:20',
    end: '17:40',
    room: '',
    teacher: '',
    kind: data.kinds[0],
  }
  const [rows, setRows] = useState<Row[]>(upload ? [] : [existing || blank])
  const [image, setImage] = useState('')
  const [raw, setRaw] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  async function load(file: File) {
    setBusy('Обработка файла…')
    setError('')
    setImage('')
    setRaw('')
    setRows([])
    try {
      if (file.size > 8 * 1024 * 1024) throw Error('Максимальный размер — 8 МБ')
      const photo = file.type.startsWith('image/')
      if (photo) {
        const reader = new FileReader()
        reader.onload = () => setImage(String(reader.result))
        reader.readAsDataURL(file)
      }
      const result = await request('import' + (photo ? '?photo=1' : ''), file)
      if (result.rows.length > 100) throw Error('Загрузите до 100 пар за раз')
      setRaw(result.text || '')
      setRows(result.rows.map((r: Partial<Row>) => ({ ...blank, ...r })))
      if (!result.rows.length)
        setError('Время пар не найдено. Можно добавить строки вручную.')
    } catch (e) {
      setError(String((e as Error).message))
    } finally {
      setBusy('')
    }
  }
  async function save() {
    setBusy('Сохранение…')
    setError('')
    try {
      await request(
        existing ? 'lessons/' + existing.id : 'lessons',
        rows,
        existing ? 'PUT' : 'POST',
      )
      done(rows[0].day)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }
  return (
    <>
      {upload && (
        <>
          <label className="drop">
            <ScanLine />
            Выбрать фото или Excel
            <small>JPG, PNG, XLSX · до 8 МБ</small>
            <input
              hidden
              type="file"
              disabled={!!busy}
              accept=".xlsx,.jpg,.jpeg,.png"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) load(f)
                e.target.value = ''
              }}
            />
          </label>
          <p>
            Для фото снимите один день крупно. Пример строки
            <br />
            09:00 – 10:20 Алгоритмы {data.instructors[0]} 302
          </p>
          <a href="/api/export?template=1">
            <Download /> Скачать шаблон Excel
          </a>
          {image && <img className="preview" src={image} />}
          {raw && (
            <details>
              <summary>Распознанный текст</summary>
              <pre>{raw}</pre>
            </details>
          )}
          {!!rows.length && (
            <p>
              Сверьте все строки перед публикацией. Для фото выбрана дата из
              расписания.
            </p>
          )}
        </>
      )}
      <datalist id="subjects">
        {data.subjects.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </datalist>
      {rows.map((r, i) => {
        function field(
          k: keyof Row,
          label: string,
          options?: string[],
          type = 'text',
        ) {
          const props = {
            value: r[k],
            onChange: (
              e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
            ) =>
              setRows(
                rows.map((item, j) =>
                  i === j ? { ...item, [k]: e.target.value } : item,
                ),
              ),
          }
          return (
            <label>
              {label}
              {options ? (
                <select {...props}>
                  <option value="">Выберите</option>
                  {options.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              ) : (
                <input
                  {...props}
                  type={type}
                  list={k === 'subject' ? 'subjects' : undefined}
                />
              )}
            </label>
          )
        }
        return (
          <section className="fields" key={i}>
            <div className="row">
              <b>
                Пара {i + 1} · {data.cohort}
              </b>
              {!existing && (
                <button
                  aria-label="Убрать строку"
                  onClick={() => setRows(rows.filter((_, j) => j !== i))}
                >
                  <Trash2 />
                </button>
              )}
            </div>
            <div className="triple">
              {field('day', 'Дата', undefined, 'date')}
              {field('start', 'Начало', undefined, 'time')}
              {field('end', 'Конец', undefined, 'time')}
            </div>
            <div className="double">
              {field('subject', 'Предмет')}
              {field('teacher', 'Преподаватель', data.instructors)}
              {field('room', 'Аудитория')}
              {field('kind', 'Тип', data.kinds)}
            </div>
          </section>
        )
      })}
      <footer>
        {error && <p role="alert">{error}</p>}
        <div className="row">
          {!existing && (
            <button
              disabled={!!busy}
              onClick={() =>
                setRows([...rows, { ...blank, day: rows.at(-1)?.day || day }])
              }
            >
              <Plus />
              Строка
            </button>
          )}
          <button
            className="primary"
            disabled={!!busy || !rows.length}
            onClick={save}
          >
            {busy || 'Опубликовать'}
          </button>
        </div>
      </footer>
    </>
  )
}
