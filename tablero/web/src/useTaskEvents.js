import { useEffect, useRef } from 'react'

const MIN_DELAY = 1000
const MAX_DELAY = 10_000
const POLICY_VIOLATION = 1008 // la API cierra así si la sesión no es válida

// Escucha los avisos de la API (/api/ws) mientras `enabled` sea true.
// - onEvent(evento): por cada mensaje.
// - onOpen(): cada vez que se (re)conecta, para resincronizar lo que se haya perdido.
// - onUnauthorized(): la sesión ya no vale; no se reintenta.
export function useTaskEvents(enabled, handlers) {
  const ref = useRef(handlers)
  useEffect(() => {
    ref.current = handlers
  })

  useEffect(() => {
    if (!enabled) return
    let ws
    let timer
    let delay = MIN_DELAY
    let stopped = false

    function connect() {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
      ws = new WebSocket(`${proto}//${location.host}/api/ws`)
      ws.onopen = () => {
        delay = MIN_DELAY
        ref.current.onOpen?.()
      }
      ws.onmessage = (e) => ref.current.onEvent?.(JSON.parse(e.data))
      ws.onclose = (e) => {
        if (stopped) return
        if (e.code === POLICY_VIOLATION) {
          ref.current.onUnauthorized?.()
          return
        }
        timer = setTimeout(connect, delay)
        delay = Math.min(delay * 2, MAX_DELAY)
      }
    }

    connect()
    return () => {
      stopped = true
      clearTimeout(timer)
      ws.close()
    }
  }, [enabled])
}
