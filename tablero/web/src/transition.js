import { flushSync } from 'react-dom'

// Ejecuta una actualización de estado con View Transitions si el navegador
// la soporta y el usuario no ha pedido reducir el movimiento.
export function withTransition(update) {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (!document.startViewTransition || reduce) {
    update()
    return
  }
  const transition = document.startViewTransition(() => flushSync(update))
  // Si empieza otra (p. ej. llega un evento justo después de soltar), esta se salta:
  // la actualización se aplica igual, solo se pierde la animación.
  transition.ready.catch(() => {})
}
