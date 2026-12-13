import { useEffect, useState } from 'react'

const KEY = 'tema'

function initialDark() {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved) return saved === 'oscuro'
  } catch {
    // localStorage no disponible
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}

export default function ThemeToggle() {
  const [dark, setDark] = useState(initialDark)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])

  function toggle() {
    const next = !dark
    setDark(next)
    try {
      localStorage.setItem(KEY, next ? 'oscuro' : 'claro')
    } catch {
      // sin persistencia
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
      title={dark ? 'Tema claro' : 'Tema oscuro'}
      className="rounded-full border border-zinc-300 bg-white px-3 py-1.5 text-lg leading-none shadow-sm hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:border-zinc-700 dark:bg-zinc-800 dark:hover:bg-zinc-700"
    >
      <span aria-hidden="true">{dark ? '☀︎' : '☾'}</span>
    </button>
  )
}
