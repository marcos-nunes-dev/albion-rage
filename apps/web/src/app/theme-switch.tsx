'use client'

// Light / dark, the same choice as the report's sun/moon button (localStorage "ang-theme"): set before
// the first paint by THEME_SCRIPT in the layout's <head>, so a page never flashes the other theme.

export const THEME_SCRIPT = `try{var t=localStorage.getItem('ang-theme');if(t)document.documentElement.dataset.theme=t}catch(e){}`

export function ThemeSwitch({ label }: { label: string }) {
  const toggle = () => {
    const root = document.documentElement
    root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light'
    try {
      localStorage.setItem('ang-theme', root.dataset.theme)
    } catch {}
  }
  return (
    <button type="button" className="theme-btn" onClick={toggle} aria-label={label} title={label}>
      <svg
        className="i-sun"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
      </svg>
      <svg
        className="i-moon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20 14.6A8.2 8.2 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6z" />
      </svg>
    </button>
  )
}
