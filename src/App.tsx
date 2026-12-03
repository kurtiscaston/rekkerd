import { useEffect, useRef } from 'react'
import { Scene } from './scene/Scene'
import { Overlay } from './ui/Overlay'
import { useStore } from './store'

export default function App() {
  const wheel = useRef(0)

  useEffect(() => {
    void useStore.getState().boot()
    // Handy for poking at state from the console: /?debug
    if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { rekkerd: useStore })
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, select, textarea')) return
      const s = useStore.getState()
      switch (e.key) {
        case 'ArrowRight':
          s.flip(1)
          break
        case 'ArrowLeft':
          s.flip(-1)
          break
        case 'ArrowUp':
          if (!s.heldId) s.setCrate(s.crate + 1)
          break
        case 'ArrowDown':
          if (!s.heldId) s.setCrate(s.crate - 1)
          break
        case 'Enter':
          if (t.closest('button')) return
          if (s.heldId) s.dropOnDeck()
          else s.pullOut()
          break
        case 'Escape':
          s.putBack()
          break
        case ' ':
          if (t.closest('button')) return
          s.togglePlay()
          break
        default:
          return
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const onWheel = (e: React.WheelEvent) => {
    if ((e.target as HTMLElement).closest('.card, .cratenav, .topbar')) return
    wheel.current += e.deltaY + e.deltaX
    const step = 90
    while (Math.abs(wheel.current) >= step) {
      const d = Math.sign(wheel.current)
      useStore.getState().flip(d)
      wheel.current -= d * step
    }
  }

  return (
    <div className="app" onWheel={onWheel}>
      <Scene />
      <Overlay />
    </div>
  )
}
