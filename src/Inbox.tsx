import { useLocale } from './Locale'
import { useEffect, useState, useRef, useCallback } from 'react'
import {
  AlarmClock,
  Bell,
  BellRing,
  BookOpen,
  CalendarDays,
  CheckCheck,
  ChevronRight,
  FileText,
  Send,
  SquareCheckBig,
} from 'lucide-react'
import { request, schoolId } from './model'

const icons = {
  deadline: AlarmClock,
  schedule: CalendarDays,
  journal: BookOpen,
  submission: Send,
  task: FileText,
  review: SquareCheckBig,
}
export type Notice = {
  id: number
  kind: keyof typeof icons
  task: number | null
  student: number | null
  cohort: string
  day: string | null
  created: number
  title: string
  message: string
  seen: number
}
type Batch = {
  items: Notice[]
  unread: number
  more: boolean
  member: number
  school: number
}

export function useInbox(member: number | undefined, refresh: () => void) {
  const [batch, set] = useState<Batch>()
  const [error, report] = useState('')
  const [busy, wait] = useState(false)
  const current = useRef(0)
  const last = useRef<number | undefined>(undefined)
  const update = useRef(refresh)
  useEffect(() => {
    update.current = refresh
  }, [refresh])
  const load = useCallback(
    async (before?: number) => {
      if (!member) return
      const id = ++current.current
      try {
        const response: Batch = await request(
          'notifications' + (before ? '?before=' + before : ''),
        )
        if (id !== current.current) return
        if (response.school !== schoolId || response.member !== member) {
          location.reload()
          return
        }
        if (!before) {
          const top = response.items[0]?.id || 0
          if (last.current !== undefined && last.current !== top)
            update.current()
          last.current = top
        }
        set((prev) => {
          if (!prev) return response
          if (before)
            return { ...response, items: [...prev.items, ...response.items] }
          const bottom = response.items.at(-1)?.id
          const tail =
            bottom && response.more && prev.items.some((n) => n.id === bottom)
              ? prev.items.filter((n) => n.id < bottom)
              : []
          return tail.length
            ? {
                ...response,
                items: [...response.items, ...tail],
                more: prev.more,
              }
            : response
        })
        report('')
      } catch (e) {
        if (id === current.current) report((e as Error).message)
      }
    },
    [member],
  )
  useEffect(() => {
    if (!member) return
    function poll() {
      if (!document.hidden && !busy) load()
    }
    if (!busy) load()
    window.addEventListener('focus', poll)
    document.addEventListener('visibilitychange', poll)
    const timer = setInterval(poll, 15000)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', poll)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [member, load, busy])
  async function read(item?: Notice) {
    if (!batch?.items.length || busy) return false
    wait(true)
    const through = batch.items[0].id
    try {
      await request('notifications/read', item ? { id: item.id } : { through })
      set(
        (prev) =>
          prev && {
            ...prev,
            unread: Math.max(0, prev.unread - (item ? 1 : batch.unread)),
            items: prev.items.map((n) =>
              (item ? n.id === item.id : n.id <= through)
                ? { ...n, seen: 1 }
                : n,
            ),
          },
      )
      return true
    } catch (e) {
      report((e as Error).message)
      return false
    } finally {
      wait(false)
    }
  }
  return { batch, load, error, busy, read }
}

export function BellButton({
  count,
  open,
}: {
  count: number
  open: () => void
}) {
  const { tr } = useLocale()

  return (
    <button
      className="bell"
      aria-label={tr('Уведомления ·') + ' ' + count}
      onClick={open}
    >
      {count ? <BellRing /> : <Bell />}
      {count > 0 && <span>{count > 99 ? '99+' : count}</span>}
    </button>
  )
}
export function Inbox({
  inbox,
  visit,
}: {
  inbox: ReturnType<typeof useInbox>
  visit: (n: Notice) => void
}) {
  const { tr, stamp, noticeTitle, noticeMessage, errorText } = useLocale()

  const { batch, load, error, busy, read } = inbox
  const [onlyUnread, toggle] = useState(false)
  const list = batch?.items.filter((n) => !onlyUnread || !n.seen) || []
  return (
    <section className="stack inbox">
      <div className="row">
        <div className="segments">
          <button aria-pressed={!onlyUnread} onClick={() => toggle(false)}>
            {tr('Все')}
          </button>
          <button aria-pressed={onlyUnread} onClick={() => toggle(true)}>
            {tr('Новые ·')} {batch?.unread || 0}
          </button>
        </div>
        {!!batch?.unread && (
          <button className="link" disabled={busy} onClick={() => read()}>
            <CheckCheck />
            {tr('Прочитать все')}
          </button>
        )}
      </div>
      {error && <p role="alert">{errorText(error)}</p>}
      {!batch && !error && <p>{tr('Загрузка…')}</p>}
      {batch && !list.length && (
        <div className="empty">
          <Bell />
          <h2>
            {onlyUnread
              ? tr('Здесь нет новых уведомлений')
              : tr('Уведомлений пока нет')}
          </h2>
        </div>
      )}
      {list.map((n) => {
        const Icon = icons[n.kind] || Bell
        return (
          <button
            key={n.id}
            className={'message ' + (n.seen ? '' : 'unread')}
            disabled={busy}
            onClick={async () => {
              if (n.seen || (await read(n))) visit(n)
            }}
          >
            <i>
              <Icon />
            </i>
            <span>
              <b>{noticeTitle(n.title)}</b>
              <p>{noticeMessage(n.kind, n.message)}</p>
              <small>
                {n.cohort} · {stamp(n.created)}
              </small>
            </span>
            <ChevronRight />
          </button>
        )
      })}
      {batch?.more && (
        <button onClick={() => load(batch.items.at(-1)?.id)}>
          {tr('Показать ещё')}
        </button>
      )}
    </section>
  )
}
