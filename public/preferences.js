{
  const root = document.documentElement
  let dark = matchMedia('(prefers-color-scheme: dark)').matches
  try {
    const theme = localStorage.getItem('campusflow.theme')
    const lang = localStorage.getItem('campusflow.language')
    if (theme === 'dark' || theme === 'light') dark = theme === 'dark'
    if (lang === 'kk' || lang === 'en') root.lang = lang
  } catch {}
  root.dataset.theme = dark ? 'dark' : 'light'
  root.style.colorScheme = root.dataset.theme
  root.style.backgroundColor = dark ? '#101522' : '#f5f7fc'
  document.addEventListener('DOMContentLoaded', () => {
    root.style.removeProperty('color-scheme')
    root.style.removeProperty('background-color')
  })
}
