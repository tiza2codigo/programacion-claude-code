export const COLUMNS = [
  { id: 'todo', title: 'Por hacer' },
  { id: 'doing', title: 'En curso' },
  { id: 'done', title: 'Hecho' },
]

export function nextColumn(id) {
  const i = COLUMNS.findIndex((c) => c.id === id)
  return i >= 0 && i < COLUMNS.length - 1 ? COLUMNS[i + 1] : null
}
