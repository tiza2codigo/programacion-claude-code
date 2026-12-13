// Lógica del tablero sin React: la usan la actualización optimista y los eventos
// que llegan por WebSocket.

export function byPosition(a, b) {
  return a.position - b.position || a.id - b.id
}

function today() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function withColumn(task, column) {
  return { ...task, column, completed_at: column === 'done' ? today() : null }
}

// Imita PATCH /tasks/{id} en el servidor. `beforeId` undefined = solo cambiar de
// columna (al final); null = al final; un id = justo antes de esa tarea.
export function moveLocal(tasks, id, column, beforeId) {
  const task = tasks.find((t) => t.id === id)
  if (!task) return tasks
  const changesColumn = task.column !== column

  if (beforeId === undefined) {
    if (!changesColumn) return tasks
    const max = Math.max(0, ...tasks.filter((t) => t.column === column).map((t) => t.position))
    return tasks.map((t) => (t.id === id ? { ...withColumn(t, column), position: max + 1 } : t))
  }

  const siblings = tasks.filter((t) => t.column === column && t.id !== id).sort(byPosition)
  const index = beforeId === null ? siblings.length : siblings.findIndex((t) => t.id === beforeId)
  if (index < 0) return tasks
  siblings.splice(index, 0, task)
  const positions = new Map(siblings.map((t, i) => [t.id, i + 1]))
  return tasks.map((t) => {
    if (!positions.has(t.id)) return t
    const moved = t.id === id && changesColumn ? withColumn(t, column) : t
    return { ...moved, position: positions.get(t.id) }
  })
}

// ¿Soltar la tarea en ese hueco la deja exactamente donde estaba?
export function isSameSpot(tasks, id, column, beforeId) {
  const task = tasks.find((t) => t.id === id)
  if (!task || task.column !== column) return false
  if (beforeId === id) return true
  const col = tasks.filter((t) => t.column === column).sort(byPosition)
  const next = col[col.findIndex((t) => t.id === id) + 1]
  return (next?.id ?? null) === beforeId
}

// Aplica las tareas que manda el servidor (respuesta o evento). Gana siempre la
// versión más alta, así que da igual en qué orden lleguen: todos los navegadores
// acaban con lo mismo que la base de datos. `deleted` guarda id → versión de borrado.
// Con `orEqual` también gana a igual versión: la respuesta del servidor a un
// movimiento propio deshace la versión optimista aunque el servidor no cambiara nada.
export function upsertTasks(tasks, incoming, deleted, { orEqual = false } = {}) {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  for (const t of incoming) {
    const current = byId.get(t.id)
    if ((deleted.get(t.id) ?? 0) >= t.version) continue
    if (!current || current.version < t.version || (orEqual && current.version === t.version)) {
      byId.set(t.id, t)
    }
  }
  return [...byId.values()]
}

export function applyEvent(tasks, event, deleted) {
  if (event.type === 'tasks.upserted') return upsertTasks(tasks, event.tasks, deleted)
  if (event.type === 'task.deleted') {
    deleted.set(event.id, event.version)
    return tasks.filter((t) => t.id !== event.id)
  }
  return tasks
}

// Lista completa recién pedida al servidor: manda ella, salvo tareas que ya
// tengamos con una versión más nueva (eventos llegados mientras se pedía).
export function mergeSnapshot(tasks, snapshot, deleted) {
  const local = new Map(tasks.map((t) => [t.id, t]))
  return snapshot
    .filter((t) => (deleted.get(t.id) ?? 0) < t.version)
    .map((t) => (local.get(t.id)?.version > t.version ? local.get(t.id) : t))
}
