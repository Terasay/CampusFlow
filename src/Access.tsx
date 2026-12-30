import { useLocale, Preferences } from './Locale'
import { useEffect, useState, type ReactNode } from 'react'
import {
  ScanLine,
  Mail,
  LockKeyhole,
  Eye,
  EyeOff,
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
import Scanner from './Scanner'
import './access.css'

function Secret({ code }: { code: string }) {
  const { tr } = useLocale()

  const [copied, set] = useState(false)
  return (
    <div className="secret">
      <input
        aria-label={tr('Код')}
        readOnly
        value={code}
        onFocus={(e) => e.currentTarget.select()}
      />
      <button
        type="button"
        aria-label={tr('Скопировать')}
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
  const { tr, errorText } = useLocale()

  const [error, setError] = useState('')
  const [secret, setSecret] = useState('')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const student = mode === 'join'
  const school = mode === 'schools'
  const login = mode === 'login'
  const auth = !student && !school
  if (secret)
    return (
      <div className="stack">
        <h2>{tr('Сохраните резервный код')}</h2>
        <p>
          {tr(
            'Он понадобится для восстановления пароля. Сохраните его в менеджере паролей. Этот код показывается один раз и заменяет предыдущий.',
          )}
        </p>
        <Secret code={secret} />
        <button className="primary" onClick={() => location.reload()}>
          {tr('Я сохранил код')}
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
      <h2>{tr(titles[mode])}</h2>
      {school && (
        <p>
          {tr(
            'Вы станете администратором. Добавить другие группы можно позже.',
          )}
        </p>
      )}
      {student && (
        <p>
          {tr(
            'Попросите у администратора персональный код. Он определяет ваше заведение, роль и группу.',
          )}
        </p>
      )}
      {(school || mode === 'register') && (
        <label>
          {school ? tr('Название заведения') : tr('Имя и фамилия')}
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
            {tr('Город')}
            <input name="city" maxLength={90} required />
          </label>
          <label>
            {tr('Первая группа')}
            <input
              name="group"
              placeholder={tr('Например, ИС-24-1')}
              maxLength={90}
              required
            />
          </label>
        </>
      )}
      {auth && mode !== 'password' && (
        <label>
          {tr('Электронная почта')}
          <span className="entry">
            <Mail />
            <input
              name="email"
              type="email"
              autoComplete="username"
              placeholder="name@example.com"
              maxLength={254}
              required
            />
          </span>
        </label>
      )}
      {(student || mode === 'recover') && (
        <label>
          {student ? tr('Код приглашения') : tr('Резервный код')}
          <input name="code" autoComplete="off" required />
        </label>
      )}
      {mode === 'password' && (
        <label>
          {tr('Текущий пароль')}
          <input
            type="password"
            name="current"
            required
            autoComplete="current-password"
          />
        </label>
      )}
      {auth && (
        <div className="password">
          <div className="row">
            <label htmlFor="password">
              {login || mode === 'register' ? tr('Пароль') : tr('Новый пароль')}
            </label>
            {login && (
              <button
                type="button"
                className="link"
                onClick={() => change('recover')}
              >
                {tr('Забыли пароль?')}
              </button>
            )}
          </div>
          <div className="entry">
            <LockKeyhole />
            <input
              id="password"
              name="password"
              autoComplete={login ? 'current-password' : 'new-password'}
              type={visible ? 'text' : 'password'}
              minLength={10}
              maxLength={128}
              placeholder={
                login ? tr('Введите пароль') : tr('Минимум 10 символов')
              }
              required
            />
            <button
              type="button"
              aria-label={visible ? tr('Скрыть пароль') : tr('Показать пароль')}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff /> : <Eye />}
            </button>
          </div>
        </div>
      )}
      {auth && !login && (
        <label>
          {tr('Повторите пароль')}
          <input
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
          />
        </label>
      )}
      {error && <p role="alert">{errorText(error)}</p>}
      <button className="primary" disabled={busy}>
        {busy ? tr('Подождите…') : tr(labels[mode])}
        <ArrowRight />
      </button>
      {login && <p className="divider">{tr('Впервые здесь?')}</p>}
      {auth && mode !== 'password' && (
        <button
          type="button"
          onClick={() => change(login ? 'register' : 'login')}
        >
          {login ? tr('Создать аккаунт') : tr('Вернуться ко входу')}
        </button>
      )}
    </form>
  )
}

export function ProfilePanel({ account }: { account: Account }) {
  const { tr, errorText } = useLocale()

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
        <button onClick={() => change(undefined)}>{tr('Назад')}</button>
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
              {s.city} · {tr(roles[s.role])}
            </small>
          </span>
          {account.school === s.id && <Check />}
        </button>
      ))}
      {!account.schools.length && (
        <p>
          {tr(
            'Создайте своё учебное заведение или присоединитесь по приглашению администратора.',
          )}
        </p>
      )}
      <button className="primary" onClick={() => change('schools')}>
        <Building2 />
        {tr('Создать заведение')}
      </button>
      <button onClick={() => change('join')}>
        <Ticket />
        {tr('Ввести код приглашения')}
      </button>
      <div className="row">
        <button className="link" onClick={() => change('password')}>
          <KeyRound />
          {tr('Сменить пароль')}
        </button>
        <button className="link" onClick={() => act('logout')}>
          <LogOut />
          {tr('Выйти')}
        </button>
      </div>
      {error && <p role="alert">{errorText(error)}</p>}
    </div>
  )
}

export function Access({
  children,
}: {
  children: (account: Account) => ReactNode
}) {
  const { tr } = useLocale()

  const [account, set] = useState<Account | null>()
  const [mode, change] = useState<Mode>('login')
  const [scanner, setScanner] = useState(false)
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
          {tr('Не удалось подключиться. Повторить')}
        </button>
      </main>
    )
  if (account === undefined)
    return <main className="gate">{tr('Загрузка…')}</main>
  if (account?.school) return children(account)
  return (
    <main className="gate">
      <div className="welcomeContainer">
        <div className="row masthead">
          <div className="brand">
            <img src="/icon.svg" width="40" height="40" alt="" />
            CampusFlow
          </div>
          <Preferences />
        </div>
        <section className="welcome">
          <div className="intro">
            <h1>
              {account ? (
                tr('Ваш учебный кабинет')
              ) : (
                <>
                  {tr('С листа прямо')}
                  <br />
                  <span>{tr('в календарь')}</span>
                </>
              )}
            </h1>
            <p>
              {account
                ? tr(
                    'Расписание занятий, посещаемость и оценки для студентов и преподавателей.',
                  )
                : tr(
                    'Распознайте расписание по фото. В личном кабинете вас ждут задания, оценки и отзывы преподавателей.',
                  )}
            </p>
            {!account && (
              <button className="scanEntry" onClick={() => setScanner(true)}>
                <ScanLine />
                {tr('Сканировать без входа')}
              </button>
            )}
          </div>
          <div className="access">
            {account ? (
              <ProfilePanel account={account} />
            ) : (
              <AccessForm key={mode} mode={mode} change={change} />
            )}
          </div>
        </section>
        {scanner && <Scanner close={() => setScanner(false)} />}
      </div>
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
  const { tr, errorText } = useLocale()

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
              ? tr('Преподаватели')
              : t === 'student'
                ? tr('Студенты')
                : tr('Группы')}
          </button>
        ))}
      </div>
      {tab === 'student' && (
        <label>
          {tr('Группа')}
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
          {tab === 'group' ? tr('Название группы') : tr('Имя и фамилия')}
          <input name="name" required maxLength={90} />
        </label>
        <button disabled={busy} className="primary">
          {tr('Добавить')}
        </button>
      </form>
      {error && <p role="alert">{errorText(error)}</p>}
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
              {tr('Студенты')}
            </button>
          </div>
        ))
      ) : (
        <>
          <p>
            {tr(
              'После добавления выдайте персональный код. Участник вводит его в своём аккаунте. Новый код отменяет предыдущий.',
            )}
          </p>
          {invite && (
            <div className="issued">
              <b>{invite.name}</b>
              <p>{tr('Одноразовый код на 7 дней. Скопируйте его сейчас.')}</p>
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
                      ? tr('Доступ закрыт')
                      : m.linked
                        ? tr('Аккаунт подключён')
                        : pending
                          ? tr('Код выдан')
                          : tr('Без аккаунта')}
                  </small>
                </span>
                <div className="actions">
                  {!!m.active && !m.linked && (
                    <>
                      <button disabled={busy} onClick={() => act('invite')}>
                        {pending ? tr('Новый код') : tr('Выдать код')}
                      </button>
                      {!!pending && (
                        <button disabled={busy} onClick={() => act('revoke')}>
                          {tr('Отозвать')}
                        </button>
                      )}
                    </>
                  )}
                  <button
                    disabled={busy}
                    onClick={() => act(m.active ? 'disable' : 'enable')}
                  >
                    {m.active ? tr('Отключить') : tr('Включить')}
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
