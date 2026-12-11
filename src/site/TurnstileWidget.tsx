import { useEffect, useRef, useState } from 'react'

type TurnstileApi = {
  render: (container: HTMLElement, options: {
    sitekey: string
    action: string
    theme: 'auto'
    appearance: 'always'
    callback: (token: string) => void
    'expired-callback': () => void
    'error-callback': () => void
  }) => string
  remove: (widgetId: string) => void
}

declare global {
  interface Window { turnstile?: TurnstileApi }
}

function loadTurnstile() {
  return new Promise<TurnstileApi>((resolve, reject) => {
    if (window.turnstile) { resolve(window.turnstile); return }
    let script = document.querySelector<HTMLScriptElement>('script[data-langua-turnstile]')
    const created = !script
    if (!script) {
      script = document.createElement('script')
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.async = true
      script.defer = true
      script.dataset.languaTurnstile = 'true'
    }
    if (script.dataset.loaded === 'true') { reject(new Error('Turnstile did not initialize.')); return }
    script.addEventListener('load', () => {
      script!.dataset.loaded = 'true'
      if (window.turnstile) resolve(window.turnstile)
      else reject(new Error('Turnstile did not initialize.'))
    }, { once: true })
    script.addEventListener('error', () => reject(new Error('Turnstile could not load.')), { once: true })
    if (created) document.head.appendChild(script)
  })
}

export default function TurnstileWidget({ siteKey, action, onToken }: { siteKey: string; action: 'register' | 'login'; onToken: (token: string) => void }) {
  const container = useRef<HTMLDivElement>(null)
  const tokenHandler = useRef(onToken)
  const [loadError, setLoadError] = useState(false)
  tokenHandler.current = onToken

  useEffect(() => {
    let disposed = false
    let widgetId = ''
    void loadTurnstile().then(turnstile => {
      if (disposed || !container.current) return
      widgetId = turnstile.render(container.current, {
        sitekey: siteKey,
        action,
        theme: 'auto',
        appearance: 'always',
        callback: token => { setLoadError(false); tokenHandler.current(token) },
        'expired-callback': () => tokenHandler.current(''),
        'error-callback': () => { tokenHandler.current(''); setLoadError(true) }
      })
    }).catch(() => { if (!disposed) setLoadError(true) })
    return () => {
      disposed = true
      if (widgetId) window.turnstile?.remove(widgetId)
      tokenHandler.current('')
    }
  }, [siteKey, action])

  return <div className="turnstile-wrap"><div className="turnstile-slot" ref={container} />{loadError && <p className="form-error">The security check could not load. Refresh the page and try again.</p>}</div>
}
