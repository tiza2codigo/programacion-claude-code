import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Board from './components/Board.jsx'
import LoginScreen from './components/LoginScreen.jsx'
import Switch from './components/Switch.jsx'
import ThemeToggle from './components/ThemeToggle.jsx'
import { api } from './api.js'
import { COLUMNS, nextColumn } from './columns.js'
import {
  applyEvent,
  isSameSpot,
  loadedPart,
  mergeSnapshot,
  moveLocal,
  PAGE_SIZE,
  pageState,
  upsertTasks,
} from './tasks.js'
import { withTransition } from './transition.js'
import { useTaskEvents } from './useTaskEvents.js'

// Al recargar se vuelven a pedir las tarjetas que ya se veían, hasta este máximo.
const MAX_RELOAD = 1000

function mapColumns(fn) {
  return Object.fromEntries(COLUMNS.map((c) => [c.id, fn(c.id)]))
}

export default function App() {
  // undefined = comprobando la sesión; null = sin sesión
  const [user, setUser] = useState(undefined)
  const [tasks, setTasks] = useState([])
  // columna → { edge, complete, total } (ver pageState)
  const [pages, setPages] = useState({})
  const [loadingMore, setLoadingMore] = useState({})
  const [onlyMine, setOnlyMine] = useState(false)
  const [error, setError] = useState(null)
  // id → versión de las tareas borradas, para ignorar eventos atrasados
  const deleted = useRef(new Map())
  // Sube con cada recarga completa: las respuestas de antes se descartan
  const lastRefresh = useRef(0)
  const lastTotals = useRef(0)
  const totalsTimer = useRef(null)
  // Tarjetas que se ven ahora en cada columna (para recargar las mismas)
  const shown = useRef({})

  const assignee = onlyMine && user ? user.username : undefined

  const handleError = useCallback((e) => {
    if (e.status === 401) setUser(null)
    else setError(e.message)
  }, [])

  useEffect(() => {
    api.me().then(setUser, () => setUser(null))
  }, [])

  // Pide la primera página de cada columna (o tantas tarjetas como se vean, con `keep`)
  const refresh = useCallback(
    ({ keep = false } = {}) => {
      const n = ++lastRefresh.current
      lastTotals.current++
      const limits = mapColumns((id) =>
        keep ? Math.min(MAX_RELOAD, Math.max(PAGE_SIZE, shown.current[id] ?? 0)) : PAGE_SIZE,
      )
      Promise.all(COLUMNS.map((c) => api.columnTasks(c.id, { limit: limits[c.id], assignee }))).then(
        (results) => {
          if (n !== lastRefresh.current) return
          setTasks((prev) => mergeSnapshot(prev, results.flatMap((p) => p.tasks), deleted.current))
          setPages(Object.fromEntries(COLUMNS.map((c, i) => [c.id, pageState(results[i], limits[c.id])])))
        },
        handleError,
      )
    },
    [assignee, handleError],
  )

  useEffect(() => {
    if (user) refresh()
  }, [user, refresh])

  // Los contadores de las columnas incluyen tareas no cargadas: tras cada cambio se
  // vuelven a pedir al servidor (agrupando los cambios seguidos).
  const refreshTotals = useCallback(() => {
    clearTimeout(totalsTimer.current)
    totalsTimer.current = setTimeout(() => {
      const n = ++lastTotals.current
      const refreshN = lastRefresh.current
      Promise.all(COLUMNS.map((c) => api.columnTasks(c.id, { limit: 0, assignee }))).then((results) => {
        if (n !== lastTotals.current || refreshN !== lastRefresh.current) return
        setPages((prev) =>
          Object.fromEntries(
            COLUMNS.map((c, i) => [c.id, prev[c.id] && { ...prev[c.id], total: results[i].total }]),
          ),
        )
      }, handleError)
    }, 300)
  }, [assignee, handleError])

  useEffect(() => () => clearTimeout(totalsTimer.current), [])

  // Lo que se ve en cada columna: lo cargado, en orden y con el filtro aplicado
  const columns = useMemo(() => {
    const visible = assignee ? tasks.filter((t) => t.assignee === assignee) : tasks
    return mapColumns((id) => loadedPart(visible, id, pages[id]))
  }, [tasks, pages, assignee])

  useEffect(() => {
    shown.current = mapColumns((id) => columns[id].length)
  }, [columns])

  async function loadMore(column) {
    const n = lastRefresh.current
    const after = columns[column].at(-1)
    setLoadingMore((prev) => ({ ...prev, [column]: true }))
    try {
      const page = await api.columnTasks(column, { limit: PAGE_SIZE, assignee, after })
      if (n !== lastRefresh.current) return
      setTasks((prev) => upsertTasks(prev, page.tasks, deleted.current))
      setPages((prev) => ({ ...prev, [column]: pageState(page, PAGE_SIZE, prev[column]?.edge) }))
    } catch (e) {
      handleError(e)
    } finally {
      setLoadingMore((prev) => ({ ...prev, [column]: false }))
    }
  }

  // Cambios hechos en otros navegadores (y el eco de los propios, que no hace nada).
  useTaskEvents(Boolean(user), {
    onEvent: (event) => {
      withTransition(() => setTasks((prev) => applyEvent(prev, event, deleted.current)))
      refreshTotals()
    },
    onOpen: () => refresh({ keep: true }), // al reconectar se recupera lo que se haya perdido
    onUnauthorized: () => setUser(null),
  })

  // place: undefined = solo cambiar de columna; { before: id | null } o { after: id }
  async function move(id, column, place) {
    if (place !== undefined && isSameSpot(tasks, id, column, place)) return
    const from = tasks.find((t) => t.id === id)?.column
    // Se mueve ya en pantalla y luego se confirma con el servidor.
    withTransition(() => setTasks((prev) => moveLocal(prev, id, column, place)))
    setPages((prev) => {
      const next = { ...prev }
      if (from && from !== column) {
        next[from] = prev[from] && { ...prev[from], total: prev[from].total - 1 }
        next[column] = prev[column] && { ...prev[column], total: prev[column].total + 1 }
      }
      // Soltada justo detrás de la última cargada: ahora el borde es ella, para que se vea.
      const edge = prev[column]?.edge
      if (place && 'after' in place && edge?.id === place.after) {
        next[column] = { ...next[column], edge: { id, position: edge.position + 1 } }
      }
      return next
    })
    try {
      const updated = await api.moveTask(id, column, place)
      setTasks((prev) => upsertTasks(prev, [updated], deleted.current, { orEqual: true }))
      setError(null)
    } catch (e) {
      handleError(e)
      refresh({ keep: true })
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
    clearTimeout(totalsTimer.current)
    setTasks([])
    setPages({})
    deleted.current.clear()
    setOnlyMine(false)
    setError(null)
  }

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
      {user && (
        <Board
          columns={columns}
          pages={pages}
          loadingMore={loadingMore}
          onLoadMore={loadMore}
          onAdvance={advance}
          onMove={move}
        />
      )}
    </main>
  )
}
