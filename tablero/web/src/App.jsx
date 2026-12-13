import { useCallback, useEffect, useRef, useState } from 'react'
import Board from './components/Board.jsx'
import LoginScreen from './components/LoginScreen.jsx'
import Switch from './components/Switch.jsx'
import ThemeToggle from './components/ThemeToggle.jsx'
import { api } from './api.js'
import { nextColumn } from './columns.js'
import { applyEvent, isSameSpot, mergeSnapshot, moveLocal, upsertTasks } from './tasks.js'
import { withTransition } from './transition.js'
import { useTaskEvents } from './useTaskEvents.js'

export default function App() {
  // undefined = comprobando la sesión; null = sin sesión
  const [user, setUser] = useState(undefined)
  const [tasks, setTasks] = useState([])
  const [onlyMine, setOnlyMine] = useState(false)
  const [error, setError] = useState(null)
  // id → versión de las tareas borradas, para ignorar eventos atrasados
  const deleted = useRef(new Map())
  // Solo se aplica la última petición de la lista completa
  const lastRefresh = useRef(0)

  const handleError = useCallback((e) => {
    if (e.status === 401) setUser(null)
    else setError(e.message)
  }, [])

  useEffect(() => {
    api.me().then(setUser, () => setUser(null))
  }, [])

  const refresh = useCallback(() => {
    const n = ++lastRefresh.current
    api.listTasks().then((list) => {
      if (n === lastRefresh.current) setTasks((prev) => mergeSnapshot(prev, list, deleted.current))
    }, handleError)
  }, [handleError])

  useEffect(() => {
    if (user) refresh()
  }, [user, refresh])

  // Cambios hechos en otros navegadores (y el eco de los propios, que no hace nada).
  useTaskEvents(Boolean(user), {
    onEvent: (event) => withTransition(() => setTasks((prev) => applyEvent(prev, event, deleted.current))),
    onOpen: refresh, // al reconectar se recupera lo que se haya perdido
    onUnauthorized: () => setUser(null),
  })

  // beforeId: undefined = solo cambiar de columna; null = al final; id = antes de esa tarea
  async function move(id, column, beforeId) {
    if (beforeId !== undefined && isSameSpot(tasks, id, column, beforeId)) return
    // Se mueve ya en pantalla y luego se confirma con el servidor.
    withTransition(() => setTasks((prev) => moveLocal(prev, id, column, beforeId)))
    try {
      const updated = await api.moveTask(id, column, beforeId)
      setTasks((prev) => upsertTasks(prev, [updated], deleted.current, { orEqual: true }))
      setError(null)
    } catch (e) {
      handleError(e)
      refresh()
    }
  }

  function advance(id) {
    const task = tasks.find((t) => t.id === id)
    const next = task && nextColumn(task.column)
    if (next) move(id, next.id)
  }

  async function logout() {
    await api.logout().catch(() => {})
    setUser(null)
    lastRefresh.current++ // descarta una recarga que esté en camino
    setTasks([])
    deleted.current.clear()
    setOnlyMine(false)
    setError(null)
  }

  const visible = onlyMine && user ? tasks.filter((t) => t.assignee === user.username) : tasks

  return (
    <main className="mx-auto max-w-6xl p-6">
      <header className="mb-6 flex flex-wrap items-center gap-4">
        <h1 className="mr-auto text-2xl font-bold">Tablero</h1>
        {user && (
          <>
            <Switch checked={onlyMine} onChange={setOnlyMine} label="Solo las mías" />
            <span className="text-sm text-zinc-600 dark:text-zinc-300">
              Hola, <strong data-testid="current-user">{user.display_name}</strong>
            </span>
            <button
              type="button"
              onClick={logout}
              className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-indigo-500 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              Cerrar sesión
            </button>
          </>
        )}
        <ThemeToggle />
      </header>

      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-red-100 p-3 text-red-800 dark:bg-red-950 dark:text-red-200">
          {error}
        </p>
      )}

      {user === null && <LoginScreen onLogin={setUser} />}
      {user && <Board tasks={visible} onAdvance={advance} onMove={move} />}
    </main>
  )
}
