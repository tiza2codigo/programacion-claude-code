import { useState } from 'react'
import { api } from '../api.js'

const input =
  'w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-indigo-500 dark:border-zinc-600 dark:bg-zinc-900'

export default function LoginScreen({ onLogin }) {
  const [mode, setMode] = useState('login')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const isLogin = mode === 'login'

  async function submit(e) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const username = form.get('username').trim()
    const password = form.get('password')
    setBusy(true)
    setError(null)
    try {
      const user = isLogin
        ? await api.login(username, password)
        : await api.register(username, password)
      onLogin(user)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto mt-16 max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 shadow-lg dark:border-zinc-700 dark:bg-zinc-800">
      <h2 className="mb-4 text-xl font-semibold">{isLogin ? 'Iniciar sesión' : 'Crear cuenta'}</h2>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Usuario
          <input name="username" autoComplete="username" required className={input} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Contraseña
          <input
            name="password"
            type="password"
            autoComplete={isLogin ? 'current-password' : 'new-password'}
            minLength={isLogin ? undefined : 8}
            required
            className={input}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-300">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="mt-2 rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:opacity-60"
        >
          {isLogin ? 'Entrar' : 'Registrarme'}
        </button>
      </form>
      <button
        type="button"
        onClick={() => {
          setMode(isLogin ? 'register' : 'login')
          setError(null)
        }}
        className="mt-4 text-sm text-indigo-700 underline dark:text-indigo-300"
      >
        {isLogin ? '¿No tienes cuenta? Regístrate' : '¿Ya tienes cuenta? Inicia sesión'}
      </button>
    </div>
  )
}
