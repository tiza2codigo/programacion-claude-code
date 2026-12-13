import { useRef, useState } from 'react'
import TaskCard, { DRAG_TYPE } from './TaskCard.jsx'

const isTaskDrag = (e) => e.dataTransfer.types.includes(DRAG_TYPE)

// `tasks` son las tarjetas cargadas, ya en orden; `page` dice si hay más y cuántas son.
export default function Column({
  column,
  tasks: sorted,
  page,
  loadingMore,
  onLoadMore,
  onAdvance,
  onMove,
  dragging,
  onDragChange,
}) {
  const headingId = `col-${column.id}`
  const hasMore = page ? !page.complete : false
  const total = page?.total ?? sorted.length
  const remaining = Math.max(0, total - sorted.length)
  const listRef = useRef(null)
  // Hueco donde caería la tarjeta (índice entre las tarjetas visibles) o null
  const [dropIndex, setDropIndex] = useState(null)

  function indexAt(clientY) {
    const items = listRef.current?.querySelectorAll('[data-task-id]') ?? []
    const i = [...items].findIndex((el) => {
      const r = el.getBoundingClientRect()
      return clientY < r.top + r.height / 2
    })
    return i < 0 ? items.length : i
  }

  function handleDragOver(e) {
    if (!isTaskDrag(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    const i = indexAt(e.clientY)
    if (i !== dropIndex) setDropIndex(i)
  }

  function handleDragLeave(e) {
    if (!e.currentTarget.contains(e.relatedTarget)) setDropIndex(null)
  }

  function handleDrop(e) {
    if (!isTaskDrag(e)) return
    e.preventDefault()
    const id = Number(e.dataTransfer.getData(DRAG_TYPE))
    const i = indexAt(e.clientY)
    setDropIndex(null)
    onDragChange(null)
    if (!id) return
    // Debajo de la última tarjeta cargada: justo detrás de ella, no al final de la
    // columna (que puede estar muchas páginas más abajo).
    const last = sorted.at(-1)
    if (i < sorted.length) onMove(id, column.id, { before: sorted[i].id })
    else if (hasMore && last) onMove(id, column.id, { after: last.id })
    else onMove(id, column.id, { before: null })
  }

  const indicator = (
    <li key="indicador" aria-hidden="true" className="-my-1 h-1 rounded-full bg-indigo-500" />
  )

  return (
    <section
      aria-labelledby={headingId}
      data-column={column.id}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`flex flex-col rounded-2xl bg-zinc-200/60 p-3 dark:bg-zinc-900 ${
        dropIndex !== null ? 'ring-2 ring-indigo-500' : ''
      }`}
    >
      <header className="mb-3 flex items-center justify-between px-1">
        <h2 id={headingId} className="font-semibold">
          {column.title}
        </h2>
        <span
          className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
        >
          <span data-testid="column-count">{total}</span>
          <span className="sr-only"> tareas</span>
        </span>
      </header>
      {/* min-h para poder soltar en una columna vacía */}
      <ul ref={listRef} className="flex min-h-16 flex-1 flex-col gap-2">
        {sorted.flatMap((task, i) => [
          i === dropIndex && indicator,
          <li key={task.id} data-task-id={task.id}>
            <TaskCard
              task={task}
              onAdvance={onAdvance}
              dragging={dragging === task.id}
              onDragChange={onDragChange}
            />
          </li>,
        ])}
        {dropIndex === sorted.length && indicator}
      </ul>
      {hasMore && (
        <button
          type="button"
          onClick={onLoadMore}
          disabled={loadingMore}
          className="mt-3 rounded-lg px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-white/70 focus-visible:outline-2 focus-visible:outline-indigo-500 disabled:opacity-60 dark:text-indigo-300 dark:hover:bg-zinc-800"
        >
          {loadingMore ? 'Cargando…' : `Cargar más (quedan ${remaining.toLocaleString('es')})`}
        </button>
      )}
    </section>
  )
}
