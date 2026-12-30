import {
  createContext,
  useContext,
  useLayoutEffect,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { Globe2, Moon, Sun } from 'lucide-react'
import messages from './messages.json'
import { localTime } from './model'

const languages = { ru: 'Русский', kk: 'Қазақша', en: 'English' }
type Language = keyof typeof languages
const locales = { ru: 'ru-RU', kk: 'kk-KZ', en: 'en-US' }
type Theme = 'dark' | 'light'
const localeKey = 'campusflow.language'
const themeKey = 'campusflow.theme'
const asLanguage = (key: string | null): Language =>
  key === 'en' || key === 'kk' ? key : 'ru'

const months =
  'қаңтар ақпан наурыз сәуір мамыр маусым шілде тамыз қыркүйек қазан қараша желтоқсан'.split(
    ' ',
  )
const shortMonths =
  'қаң. ақп. нау. сәу. мам. мау. шіл. там. қыр. қаз. қар. жел.'.split(' ')
const weekdays =
  'жексенбі дүйсенбі сейсенбі сәрсенбі бейсенбі жұма сенбі'.split(' ')

function format(language: Language) {
  const locale = locales[language]
  function tr(key: string): string {
    if (language === 'ru' || !Object.hasOwn(messages, key)) return key
    return messages[key as keyof typeof messages][language]
  }
  function date(
    day: string,
    options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' },
  ) {
    const value = new Date(day)
    if (language === 'kk') {
      const names = options.month === 'short' ? shortMonths : months
      const weekday = options.weekday ? weekdays[value.getUTCDay()] + ', ' : ''
      const number = options.day ? value.getUTCDate() + ' ' : ''
      const year = options.year ? ' ' + value.getUTCFullYear() : ''
      return weekday + number + names[value.getUTCMonth()] + year
    }
    return value.toLocaleDateString(locale, {
      timeZone: 'UTC',
      ...options,
    })
  }
  function stamp(ms: number) {
    const [day, time] = localTime(ms).split('T')
    const year =
      day.slice(0, 4) !== localTime(Date.now()).slice(0, 4)
        ? 'numeric'
        : undefined
    return date(day, { day: 'numeric', month: 'short', year }) + ' · ' + time
  }
  function classes(n: number) {
    const form = new Intl.PluralRules(locale).select(n)
    return (
      n + ' ' + tr(form === 'one' ? 'пара' : form === 'few' ? 'пары' : 'пар')
    )
  }
  function errorText(message: string) {
    if (!message) return ''
    if (message === 'Failed to fetch' || message === 'Load failed')
      return tr('Нет соединения с сервером')
    const row = message.match(/^Строка (\d+)\. (.+)$/s)
    if (!row) return tr(message)
    const conflict = row[2].match(
      /^Пересечение с парой «(.*»,? \(.*?, \d\d:\d\d), ауд\. (.*)$/s,
    )
    const reason = conflict
      ? tr('Пересечение с парой «') +
        conflict[1] +
        tr(', ауд.') +
        ' ' +
        conflict[2]
      : tr(row[2])
    return tr('Строка') + ' ' + row[1] + '. ' + reason
  }
  function noticeTitle(title: string) {
    const grade = title.match(/^(.* ·) (\d+\/100)$/)
    return grade ? tr(grade[1]) + ' ' + grade[2] : tr(title)
  }
  function noticeDate(value: string) {
    if (!/^\d\d\.\d\d\.\d{4}$/.test(value)) return value
    return date(value.split('.').reverse().join('-'), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  }
  function noticeMessage(kind: string, message: string) {
    if (language === 'ru') return message
    if (kind === 'journal') {
      const parts = message.split(' · ')
      const changes = parts
        .pop()!
        .split(', ')
        .map((value) =>
          value.startsWith('балл ') ? tr('балл') + value.slice(4) : tr(value),
        )
      const day = parts.pop()
      if (day) parts.push(noticeDate(day))
      return [...parts, changes.join(', ')].join(' · ')
    }
    if (kind === 'schedule')
      return message
        .replace(/^Добавлено занятий:(?= \d+\. )/, tr('Добавлено занятий:'))
        .replace(
          / · (\d\d\.\d\d\.\d{4}) · (\d\d:\d\d–\d\d:\d\d · .+?) · ауд\. (.+? · .+?) · (Лекция|Практика|Лабораторная)(?= · | → |…|$)/g,
          (_, day, time, room, type) =>
            ' · ' +
            noticeDate(day) +
            ' · ' +
            time +
            ' ' +
            tr('· ауд.') +
            ' ' +
            room +
            ' · ' +
            tr(type),
        )
    return message
  }
  return {
    language,
    numberLocale: language === 'kk' ? 'ru-RU' : locale,
    tr,
    date,
    stamp,
    classes,
    errorText,
    noticeTitle,
    noticeMessage,
  }
}

const formats = { ru: format('ru'), kk: format('kk'), en: format('en') }
const LocaleContext = createContext<{
  language: Language
  theme: Theme
  setLanguage: (l: Language) => void
  setTheme: (t: Theme) => void
} | null>(null)

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {}
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [language, changeLanguage] = useState(() =>
    asLanguage(document.documentElement.lang),
  )
  const [theme, changeTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  )
  useLayoutEffect(() => {
    const root = document.documentElement
    root.lang = language
    root.dataset.theme = theme
    document.title = 'CampusFlow — ' + formats[language].tr('Учебный кабинет')
    document
      .querySelector('meta[name=theme-color]')
      ?.setAttribute('content', theme === 'dark' ? '#101522' : '#4356dc')
  }, [language, theme])
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === localeKey) changeLanguage(asLanguage(event.newValue))
      if (event.key === themeKey)
        changeTheme(event.newValue === 'dark' ? 'dark' : 'light')
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  function setLanguage(language: Language) {
    remember(localeKey, language)
    changeLanguage(language)
  }
  function setTheme(theme: Theme) {
    remember(themeKey, theme)
    changeTheme(theme)
  }
  return (
    <LocaleContext.Provider value={{ language, theme, setTheme, setLanguage }}>
      {children}
    </LocaleContext.Provider>
  )
}

export function useLocale() {
  const context = useContext(LocaleContext)!
  return formats[context.language]
}

export function Preferences() {
  const { language, theme, setTheme, setLanguage } = useContext(LocaleContext)!
  const { tr } = formats[language]
  const dark = theme === 'dark'
  const label = tr(dark ? 'Светлая тема' : 'Тёмная тема')
  return (
    <div className="preferences">
      <label title={tr('Язык')}>
        <Globe2 />
        <span>{language === 'kk' ? 'ҚАЗ' : language.toUpperCase()}</span>
        <select
          aria-label={tr('Язык')}
          value={language}
          onChange={(e) => setLanguage(asLanguage(e.target.value))}
        >
          {Object.entries(languages).map(([key, name]) => (
            <option lang={key} key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <button
        aria-label={label}
        title={label}
        type="button"
        onClick={() => setTheme(dark ? 'light' : 'dark')}
      >
        {dark ? <Sun /> : <Moon />}
      </button>
    </div>
  )
}
