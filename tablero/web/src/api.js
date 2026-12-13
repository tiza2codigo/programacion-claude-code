export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

async function request(path, { body, ...options } = {}) {
  const res = await fetch(`/api${path}`, {
    credentials: 'same-origin',
    ...options,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    const detail = Array.isArray(data.detail)
      ? data.detail.map((d) => d.msg).join('. ')
      : data.detail
    throw new ApiError(detail || `Error ${res.status}`, res.status)
  }
  return res.status === 204 ? null : res.json()
}

export const api = {
  me: () => request('/auth/me'),
  login: (username, password) =>
    request('/auth/login', { method: 'POST', body: { username, password } }),
  register: (username, password) =>
    request('/auth/register', { method: 'POST', body: { username, password } }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  // Una página de la columna; `after` es la última tarea ya cargada ({ id, position }).
  columnTasks: (column, { limit, assignee, after } = {}) => {
    const params = new URLSearchParams()
    if (limit !== undefined) params.set('limit', limit)
    if (assignee) params.set('assignee', assignee)
    if (after) {
      params.set('after_position', after.position)
      params.set('after_id', after.id)
    }
    return request(`/columns/${column}/tasks?${params}`)
  },
  // place: undefined = solo cambiar de columna; { before: id | null } o { after: id }
  moveTask: (id, column, place) =>
    request(`/tasks/${id}`, {
      method: 'PATCH',
      body:
        place === undefined
          ? { column }
          : 'after' in place
            ? { column, after_id: place.after }
            : { column, before_id: place.before },
    }),
}
