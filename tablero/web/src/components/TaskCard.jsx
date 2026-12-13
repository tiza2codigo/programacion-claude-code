import { nextColumn } from '../columns.js'

const PRIORITY = {
  high: { label: 'alta', dot: 'bg-red-500' },
  medium: { label: 'media', dot: 'bg-amber-400' },
  low: { label: 'baja', dot: 'bg-emerald-500' },
}

const dateFormat = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' })

function formatDate(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return dateFormat.format(new Date(y, m - 1, d))
}

export const DRAG_TYPE = 'text/x-tarea'

export default function TaskCard({ task, onAdvance, dragging = false, onDragChange }) {
  const next = nextColumn(task.column)
  const prio = PRIORITY[task.priority] ?? PRIORITY.medium
  const high = task.priority === 'high'

  function handleDragStart(e) {
    e.dataTransfer.setData(DRAG_TYPE, String(task.id))
    e.dataTransfer.effectAllowed = 'move'
    onDragChange?.(task.id)
  }

  return (
    <article
      data-testid="task-card"
      draggable
      onDragStart={handleDragStart}
      onDragEnd={() => onDragChange?.(null)}
      style={{ viewTransitionName: `tarea-${task.id}` }}
      className={`cursor-grab rounded-xl border bg-white p-3 shadow-md active:cursor-grabbing dark:bg-zinc-800 ${
        high ? 'border-red-500 dark:border-red-400' : 'border-zinc-200 dark:border-zinc-700'
      } ${dragging ? 'opacity-40' : ''}`}
    >
      <div className="flex items-start gap-2">
        <span
          className={`mt-1.5 size-2.5 shrink-0 rounded-full ${prio.dot}`}
          title={`Prioridad ${prio.label}`}
          aria-hidden="true"
        />
        <span className="sr-only">Prioridad {prio.label}.</span>
        <h3 className="flex-1 text-sm font-medium">{task.title}</h3>
        {task.assignee && (
          <span
            className="flex size-7 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white uppercase"
            title={`Asignada a ${task.assignee}`}
            aria-label={`Asignada a ${task.assignee}`}
            role="img"
          >
            {task.assignee[0]}
          </span>
        )}
      </div>

      {task.labels?.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1" aria-label="Etiquetas">
          {task.labels.map((l) => (
            <li
              key={l}
              className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200"
            >
              {l}
            </li>
          ))}
        </ul>
      )}

      {task.due_date && (
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          Fecha límite: <time dateTime={task.due_date}>{formatDate(task.due_date)}</time>
        </p>
      )}

      {next && (
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={() => onAdvance(task.id)}
            aria-label={`Mover «${task.title}» a ${next.title}`}
            className="rounded-lg px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-indigo-500 dark:text-indigo-300 dark:hover:bg-zinc-700"
          >
            {next.title} <span aria-hidden="true">→</span>
          </button>
        </div>
      )}
    </article>
  )
}
