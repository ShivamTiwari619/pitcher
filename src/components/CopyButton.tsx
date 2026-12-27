import { useState } from 'react'
import { copyText } from '../lib/clipboard'

export function CopyButton({ text, label = 'Copy', className = 'btn btn--ghost btn--small' }: { text: string; label?: string; className?: string }) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle')
  const copy = async () => {
    const ok = await copyText(text)
    setState(ok ? 'ok' : 'fail')
    window.setTimeout(() => setState('idle'), 1800)
  }
  return (
    <button type="button" className={className} onClick={copy}>
      <span aria-live="polite">{state === 'ok' ? 'Copied' : state === 'fail' ? 'Copy failed' : label}</span>
    </button>
  )
}
