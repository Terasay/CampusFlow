import { useEffect, useState, type ReactNode } from 'react'
import {
  GraduationCap,
  Building2,
  Ticket,
  LogOut,
  KeyRound,
  Check,
  Copy,
  ArrowRight,
} from 'lucide-react'
import { type Account, type State, scope, roles, request } from './model'
import { sessionEvents } from './model'
import './access.css'

function Secret({ code }: { code: string }) {
  const [copied, set] = useState(false)
  return (
    <div className="secret">
      <input
        aria-label="Код"
        readOnly
        value={code}
        onFocus={(e) => e.currentTarget.select()}
      />
      <button
        type="button"
        aria-label="Скопировать"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code)
            set(true)
          } catch {
            set(false)
          }
        }}
      >
        {copied ? <Check /> : <Copy />}
      </button>
    </div>
  )
}

type Mode = 'login' | 'register' | 'recover' | 'password' | 'schools' | 'join'
const titles = {
  login: 'Вход в CampusFlow',
  register: 'Регистрация',
  recover: 'Восстановление доступа',
  password: 'Смена пароля',
  schools: 'Новое учебное заведение',
  join: 'Вход по приглашению',
}
const labels = {
  login: 'Войти',
  register: 'Зарегистрироваться',
  recover: 'Восстановить доступ',
  password: 'Изменить пароль',
  schools: 'Создать заведение',
  join: 'Присоединиться',
}
function AccessForm({
  mode,
  change,
}: {
  mode: Mode
  change: (m: Mode) => void
}) {
  const [error, setError] = useState('')
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const student = mode === 'join'
  const school = mode === 'schools'
  const login = mode === 'login'
  const auth = !student && !school
  if (secret)
    return (
      <div className="stack">
        <h2>Сохраните резервный код</h2>
        <p>
          Он понадобится для восстановления пароля. Сохраните его в менеджере
          паролей. Этот код показывается один раз и заменяет предыдущий.
        </p>
        <Secret code={secret} />
        <button className="primary" onClick={() => location.reload()}>
          Я сохранил код
        </button>
      </div>
    )
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault()
        const values = Object.fromEntries(new FormData(e.currentTarget))
        if (values.confirm !== undefined && values.confirm !== values.password)
          return setError('Пароли не совпадают')
        delete values.confirm
        setBusy(true)
        setError('')
        try {
          const result = await request(mode, values)
          if (result.recovery) setSecret(result.recovery)
          else location.reload()
        } catch (e) {
          setError((e as Error).message)
        } finally {
          setBusy(false)
        }
      }}
    >
      <h2>{titles[mode]}</h2>
      {school && (
        <p>Вы станете администратором. Добавить другие группы можно позже.</p>
      )}
      {student && (
        <p>
          Попросите у администратора персональный код. Он определяет ваше
          заведение, роль и группу.
        </p>
      )}
      {(school || mode === 'register') && (
        <label>
          {school ? 'Название заведения' : 'Имя и фамилия'}
          <input
            name="name"
            autoComplete={school ? 'organization' : 'name'}
            maxLength={90}
            required
          />
        </label>
      )}
      {school && (
        <>
          <label>
            Город
            <input name="city" maxLength={90} required />
          </label>
          <label>
            Первая группа
            <input
              name="group"
              placeholder="Например, ИС-24-1"
              maxLength={90}
              required
            />
          </label>
        </>
      )}
      {auth && mode !== 'password' && (
        <label>
          Электронная почта
          <input
            name="email"
            type="email"
            autoComplete="username"
            maxLength={254}
            required
          />
        </label>
      )}
      {(student || mode === 'recover') && (
        <label>
          {student ? 'Код приглашения' : 'Резервный код'}
          <input name="code" autoComplete="off" required />
        </label>
      )}
      {mode === 'password' && (
        <label>
          Текущий пароль
          <input
            type="password"
            name="current"
            required
            autoComplete="current-password"
          />
        </label>
      )}
      {auth && (
        <label>
          {login || mode === 'register' ? 'Пароль' : 'Новый пароль'}
          <input
            name="password"
            autoComplete={login ? 'current-password' : 'new-password'}
            type="password"
            minLength={10}
            maxLength={128}
            placeholder={login ? '' : 'Минимум 10 символов'}
            required
          />
        </label>
      )}
      {auth && !login && (
        <label>
          Повторите пароль
          <input
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
          />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy}>
        {busy ? 'Подождите…' : labels[mode]}
        <ArrowRight />
      </button>
      {login && (
        <button
          type="button"
          className="link"
          onClick={() => change('recover')}
        >
          Забыли пароль?
        </button>
      )}
      {auth && mode !== 'password' && (
        <button
          type="button"
          onClick={() => change(login ? 'register' : 'login')}
        >
          {login ? 'Создать аккаунт' : 'Вернуться ко входу'}
        </button>
      )}
    </form>
  )
}

export function ProfilePanel({ account }: { account: Account }) {
  const [mode, change] = useState<Mode>()
  const [error, warn] = useState('')
  async function act(url: string, body = {}) {
    try {
      await request(url, body)
      location.reload()
    } catch (e) {
      warn((e as Error).message)
    }
  }
  if (mode)
    return (
      <div className="stack">
        <AccessForm key={mode} mode={mode} change={change} />
        <button onClick={() => change(undefined)}>Назад</button>
      </div>
    )
  return (
    <div className="stack">
      <div>
        <h2>{account.name}</h2>
        <p>{account.email}</p>
      </div>
      {account.schools.map((s) => (
        <button
          key={s.id}
          className="school"
          disabled={account.school === s.id}
          onClick={() => act('switch', { school: s.id })}
        >
          <Building2 />
          <span>
            {s.name}
            <small>
              {s.city} · {roles[s.role]}
            </small>
          </span>
          {account.school === s.id && <Check />}
        </button>
      ))}
      {!account.schools.length && (
        <p>
          Создайте своё учебное заведение или присоединитесь по приглашению
          администратора.
        </p>
      )}
      <button className="primary" onClick={() => change('schools')}>
        <Building2 />
        Создать заведение
      </button>
      <button onClick={() => change('join')}>
        <Ticket />
        Ввести код приглашения
      </button>
      <div className="row">
        <button className="link" onClick={() => change('password')}>
          <KeyRound />
          Сменить пароль
        </button>
        <button className="link" onClick={() => act('logout')}>
          <LogOut />
          Выйти
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

export function Access({
  children,
}: {
  children: (account: Account) => ReactNode
}) {
  const [account, set] = useState<Account | null>()
  const [mode, change] = useState<Mode>('login')
  const [failed, fail] = useState(false)
  useEffect(() => {
    request('account')
      .then((a) => {
        scope(a?.school || 0)
        set(a)
      })
      .catch(() => fail(true))
    const onChange = () => location.reload()
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload()
    }
    window.addEventListener('pageshow', onShow)
    sessionEvents?.addEventListener('message', onChange)
    return () => {
      sessionEvents?.removeEventListener('message', onChange)
      window.removeEventListener('pageshow', onShow)
    }
  }, [])
  if (failed)
    return (
      <main className="gate">
        <button onClick={() => location.reload()}>
          Не удалось подключиться. Повторить
        </button>
      </main>
    )
  if (account === undefined) return <main className="gate">Загрузка…</main>
  if (account?.school) return children(account)
  return (
    <main className="gate">
      <section className="welcome">
        <div className="intro">
          <div className="brand">
            <GraduationCap />
            CampusFlow
          </div>
          <h1>
            {account
              ? 'Ваш учебный кабинет'
              : 'Весь учебный день в одном месте'}
          </h1>
          <p>
            Расписание занятий, посещаемость и оценки для студентов и
            преподавателей.
          </p>
        </div>
        <div className="access">
          {account ? (
            <ProfilePanel account={account} />
          ) : (
            <AccessForm key={mode} mode={mode} change={change} />
          )}
        </div>
      </section>
    </main>
  )
}

export function Manage({
  data,
  refresh,
}: {
  data: State
  refresh: (g?: string) => Promise<void>
}) {
  const [tab, choose] = useState<'teacher' | 'student' | 'group'>('teacher')
  const [group, setGroup] = useState(data.cohort)
  const [invite, setInvite] = useState<{
    code: string
    name: string
    id: number
  }>()
  const [error, warn] = useState('')
  const [busy, setBusy] = useState(false)
  async function run(action: () => Promise<void>) {
    setBusy(true)
    warn('')
    try {
      await action()
    } catch (e) {
      warn((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const members = data.members.filter(
    (m) => m.role === tab && (tab === 'teacher' || m.cohort === group),
  )
  return (
    <div className="stack">
      <div>
        <h2>{data.school.name}</h2>
        <p>{data.school.city}</p>
      </div>
      <div className="tabs">
        {(['teacher', 'student', 'group'] as const).map((t) => (
          <button
            key={t}
            className={tab === t ? 'primary' : ''}
            onClick={() => {
              choose(t)
              warn('')
              setInvite(undefined)
            }}
          >
            {t === 'teacher'
              ? 'Преподаватели'
              : t === 'student'
                ? 'Студенты'
                : 'Группы'}
          </button>
        ))}
      </div>
      {tab === 'student' && (
        <label>
          Группа
          <select
            value={group}
            onChange={(e) => {
              setGroup(e.target.value)
              setInvite(undefined)
            }}
          >
            {data.groups.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
      )}
      <form
        className="row addmember"
        key={tab}
        onSubmit={(e) => {
          e.preventDefault()
          const form = e.currentTarget
          const name = new FormData(form).get('name')
          run(async () => {
            if (tab === 'group') {
              const result = await request('groups', { name })
              setGroup(result.group)
              await refresh(result.group)
            } else {
              await request('members', { name, role: tab, cohort: group })
              await refresh(group)
            }
            form.reset()
          })
        }}
      >
        <label>
          {tab === 'group' ? 'Название группы' : 'Имя и фамилия'}
          <input name="name" required maxLength={90} />
        </label>
        <button disabled={busy} className="primary">
          Добавить
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {tab === 'group' ? (
        data.groups.map((g) => (
          <div key={g} className="row member">
            <b>{g}</b>
            <button
              onClick={() => {
                setGroup(g)
                choose('student')
              }}
            >
              Студенты
            </button>
          </div>
        ))
      ) : (
        <>
          <p>
            После добавления выдайте персональный код. Участник вводит его в
            своём аккаунте. Новый код отменяет предыдущий.
          </p>
          {invite && (
            <div className="issued">
              <b>{invite.name}</b>
              <p>Одноразовый код на 7 дней. Скопируйте его сейчас.</p>
              <Secret key={invite.code} code={invite.code} />
            </div>
          )}
          {members.map((m) => {
            const pending = m.expires && m.expires > Date.now()
            const act = (action: string) =>
              run(async () => {
                const result = await request(
                  'members/' + m.id + '/' + action,
                  {},
                )
                if (result.code)
                  setInvite({ code: result.code, name: m.name, id: m.id })
                else if (invite?.id === m.id) setInvite(undefined)
                await refresh(group)
              })
            return (
              <div className="row member" key={m.id}>
                <span>
                  {m.name}
                  <small>
                    {!m.active
                      ? 'Доступ закрыт'
                      : m.linked
                        ? 'Аккаунт подключён'
                        : pending
                          ? 'Код выдан'
                          : 'Без аккаунта'}
                  </small>
                </span>
                <div className="actions">
                  {!!m.active && !m.linked && (
                    <>
                      <button disabled={busy} onClick={() => act('invite')}>
                        {pending ? 'Новый код' : 'Выдать код'}
                      </button>
                      {!!pending && (
                        <button disabled={busy} onClick={() => act('revoke')}>
                          Отозвать
                        </button>
                      )}
                    </>
                  )}
                  <button
                    disabled={busy}
                    onClick={() => act(m.active ? 'disable' : 'enable')}
                  >
                    {m.active ? 'Отключить' : 'Включить'}
                  </button>
                </div>
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}
