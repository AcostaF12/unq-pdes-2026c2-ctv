export function readTheme(): 'light' | 'dark' {
  try {
    return localStorage.getItem('ctv-theme') === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}
