import { useState } from 'react'
import { COLUMNS } from '../columns.js'
import Column from './Column.jsx'

export default function Board({ tasks, onAdvance, onMove }) {
  // id de la tarjeta que se está arrastrando (para atenuarla)
  const [dragging, setDragging] = useState(null)

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {COLUMNS.map((col) => (
        <Column
          key={col.id}
          column={col}
          tasks={tasks.filter((t) => t.column === col.id)}
          onAdvance={onAdvance}
          onMove={onMove}
          dragging={dragging}
          onDragChange={setDragging}
        />
      ))}
    </div>
  )
}
