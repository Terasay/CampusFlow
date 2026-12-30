{
  const root = document.documentElement
  let dark = matchMedia('(prefers-color-scheme: dark)').matches
  try {
    const theme = localStorage.getItem('campusflow.theme')
    const lang = localStorage.getItem('campusflow.language')
    if (theme === 'dark' || theme === 'light') dark = theme === 'dark'
    if (lang === 'kk' || lang === 'en') root.lang = lang
  } catch {}
  const url = new URL(location.href)
  const requested = url.searchParams.get('lang')
  if (['ru', 'kk', 'en'].includes(requested)) {
    root.lang = requested
    try {
      localStorage.setItem('campusflow.language', requested)
    } catch {}
    url.searchParams.delete('lang')
    history.replaceState(null, '', url)
  }
  root.dataset.theme = dark ? 'dark' : 'light'
  root.style.colorScheme = root.dataset.theme
  root.style.backgroundColor = dark ? '#101e1b' : '#f7f5ed'
  document.addEventListener('DOMContentLoaded', () => {
    root.style.removeProperty('color-scheme')
    root.style.removeProperty('background-color')
  })
}
