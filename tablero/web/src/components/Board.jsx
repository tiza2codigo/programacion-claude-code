import { useState } from 'react'
import { COLUMNS } from '../columns.js'
import Column from './Column.jsx'

// columns: columna → tareas que se ven (ya ordenadas); pages: columna → paginación
export default function Board({ columns, pages, loadingMore, onLoadMore, onAdvance, onMove }) {
  // id de la tarjeta que se está arrastrando (para atenuarla)
  const [dragging, setDragging] = useState(null)

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {COLUMNS.map((col) => (
        <Column
          key={col.id}
          column={col}
          tasks={columns[col.id]}
          page={pages[col.id]}
          loadingMore={Boolean(loadingMore[col.id])}
          onLoadMore={() => onLoadMore(col.id)}
          onAdvance={onAdvance}
          onMove={onMove}
          dragging={dragging}
          onDragChange={setDragging}
        />
      ))}
    </div>
  )
}
