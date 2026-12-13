// Lógica del tablero sin React: la usan la actualización optimista y los eventos
// que llegan por WebSocket.

export function byPosition(a, b) {
  return a.position - b.position || a.id - b.id
}

export const PAGE_SIZE = 50

// Estado de la paginación de una columna a partir de la página recibida:
// - edge: la última tarea cargada; lo que va detrás aún no se ha pedido.
// - complete: ya está cargada entera (los eventos la mantienen al día).
// - total: tareas que tiene en el servidor (con el filtro aplicado).
export function pageState(page, limit, previousEdge = null) {
  const last = page.tasks.at(-1)
  return {
    edge: last ? { id: last.id, position: last.position } : previousEdge,
    complete: page.tasks.length < limit || page.tasks.length >= page.total,
    total: page.total,
  }
}

// Tareas de una columna que se pueden mostrar, en orden: solo hasta el borde de lo
// cargado. Por WebSocket llegan también tareas de más abajo (p. ej. las que se mandan
// al final); se ocultan hasta que se cargue su página para no dejar huecos.
export function loadedPart(tasks, columnId, page) {
  const sorted = tasks.filter((t) => t.column === columnId).sort(byPosition)
  if (!page) return []
  if (page.complete) return sorted
  // El borde se mueve con su tarea; si se ha ido de la columna, queda donde estaba.
  const edge = sorted.find((t) => t.id === page.edge?.id) ?? page.edge
  return edge ? sorted.filter((t) => byPosition(t, edge) <= 0) : []
}

function today() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function withColumn(task, column) {
  return { ...task, column, completed_at: column === 'done' ? today() : null }
}

// Dónde se suelta una tarea (`place`):
// - undefined: solo cambia de columna (al final de la columna en el servidor)
// - { before: null }: al final; { before: id }: justo antes de esa tarea
// - { after: id }: justo después de esa tarea

function indexIn(siblings, place) {
  if ('after' in place) {
    const i = siblings.findIndex((t) => t.id === place.after)
    return i < 0 ? -1 : i + 1
  }
  return place.before === null ? siblings.length : siblings.findIndex((t) => t.id === place.before)
}

// Imita PATCH /tasks/{id} en el servidor.
export function moveLocal(tasks, id, column, place) {
  const task = tasks.find((t) => t.id === id)
  if (!task) return tasks
  const changesColumn = task.column !== column

  if (place === undefined) {
    if (!changesColumn) return tasks
    const max = Math.max(0, ...tasks.filter((t) => t.column === column).map((t) => t.position))
    return tasks.map((t) => (t.id === id ? { ...withColumn(t, column), position: max + 1 } : t))
  }

  const siblings = tasks.filter((t) => t.column === column && t.id !== id).sort(byPosition)
  const index = indexIn(siblings, place)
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
export function isSameSpot(tasks, id, column, place) {
  const task = tasks.find((t) => t.id === id)
  if (!task || task.column !== column) return false
  const col = tasks.filter((t) => t.column === column).sort(byPosition)
  const i = col.findIndex((t) => t.id === id)
  if ('after' in place) return place.after === id || col[i - 1]?.id === place.after
  if (place.before === id) return true
  return (col[i + 1]?.id ?? null) === place.before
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
