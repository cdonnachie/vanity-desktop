import { useEffect, useMemo, useRef, useState } from 'react'

const BASE58_REGEX = /^[1-9A-HJ-NP-Za-km-z]*$/
const stripToBase58 = (s: string) => s.replace(/[^1-9A-HJ-NP-Za-km-z]/g, '')

export default function App() {
  const [pattern, setPattern] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [compressed, setCompressed] = useState(true)
  const [running, setRunning] = useState(false)
  const [rate, setRate] = useState(0)
  const [total, setTotal] = useState(0)
  const [prob, setProb] = useState<number | null>(null)
  const [eta50, setEta50] = useState<number | null>(null)
  const [coins, setCoins] = useState<Array<{ code: string; name: string; prefix: string }>>([])
  const [coin, setCoin] = useState<string>('AVN')
  const [devices, setDevices] = useState<Array<{ id: number; name: string; devStr?: string }>>([])
  const [selectedDev, setSelectedDev] = useState<string | undefined>(undefined)
  const [found, setFound] = useState<{ address: string; wif: string } | null>(null)
  const jobId = useRef<string | null>(null)

  useEffect(() => {
    const vd = (window as any).vanityDesktop;
    if (vd && typeof vd.listCoins === 'function') {
      vd.listCoins().then((cs: any[]) => {
        setCoins(cs || [])
        if (cs && cs.find((c: any) => c.code === 'AVN')) setCoin('AVN')
        else if (cs && cs.length) setCoin(cs[0].code)
      }).catch(() => { })
    }
    if (vd && typeof vd.listDevices === 'function') {
      vd.listDevices().then((ds: any[]) => {
        setDevices(ds || [])
        if (ds && ds.length > 0) {
          setSelectedDev(ds[0].devStr)
        }
      }).catch(() => { })
    }
  }, [])

  useEffect(() => {
    const vd = (window as any).vanityDesktop;
    if (!vd) return;
    if (typeof vd.onProgress === 'function') {
      vd.onProgress((e: any) => {
        if (e.jobId !== jobId.current) return
        if (typeof e.rateKps === 'number') setRate(e.rateKps)
        if (typeof e.total === 'number') setTotal(e.total)
        if (typeof e.prob === 'number') setProb(e.prob)
        if (typeof e.eta50s === 'number') setEta50(e.eta50s)
      })
    }
    if (typeof vd.onFound === 'function') {
      vd.onFound((e: any) => {
        if (e.jobId !== jobId.current) return
        setFound({ address: e.address, wif: e.wif })
        setRunning(false)
      })
    }
    if (typeof vd.onError === 'function') {
      vd.onError((_e: any) => {
        setRunning(false)
      })
    }
  }, [])

  const estimate = useMemo(() => {
    const n = pattern.length
    if (n === 0) return null
    const letters = (pattern.match(/[A-Za-z]/g) || []).length
    const favorable = caseSensitive ? 1 : Math.pow(2, letters)
    const totalComb = Math.pow(58, n)
    const p = favorable / totalComb
    const medianTries = Math.log(2) / Math.max(p, Number.EPSILON)
    const medianSec = rate > 0 ? medianTries / rate : null
    const fmtTime = (sec: number | null) => {
      if (sec == null) return '—'
      if (sec < 90) return `${Math.max(1, Math.round(sec))}s`
      const min = sec / 60
      if (min < 90) return `${Math.round(min)}m`
      const hr = min / 60
      if (hr < 48) return `${hr.toFixed(hr < 10 ? 1 : 0)}h`
      const day = hr / 24
      if (day < 60) return `${day.toFixed(day < 10 ? 1 : 0)}d`
      const yr = day / 365
      return `${yr.toFixed(1)}y`
    }
    return fmtTime(medianSec)
  }, [pattern, caseSensitive, rate])

  async function start() {
    if (running) return
    setFound(null)
    setTotal(0)
    setRate(0)
    setProb(null)
    setEta50(null)
    setRunning(true)
    const payload = { pattern, caseSensitive, compressed, devStr: selectedDev, coin }
    const res = await (window as any).vanityDesktop!.start(payload)
    jobId.current = res.jobId
  }
  async function stop() {
    setRunning(false)
    const id = jobId.current
    jobId.current = null
    if (id) await (window as any).vanityDesktop!.stop(id)
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/40 backdrop-blur">
        <div className="mx-auto max-w-4xl px-4 py-4">
          <h1 className="text-2xl font-semibold">GPU Vanity Address Generator</h1>
          <p className="text-muted-foreground">Generate vanity addresses for multiple coins with your GPU.</p>
        </div>
      </header>

      <main className="mx-auto max-w-4xl p-4">
        <div className="mb-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Security: run this app offline (Airplane mode) while generating keys. You can share the Address, but keep the WIF/Privkey secret and store it offline (paper or an encrypted manager).
        </div>
        <div className="rounded-lg border border-border bg-card p-4 shadow-sm">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-sm font-medium">Prefix</label>
              <input
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-base outline-none ring-0 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
                value={pattern}
                onChange={(e) => setPattern(stripToBase58(e.target.value))}
                placeholder="e.g. CraigD"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Pattern applies after the coin’s visible prefix.
              </p>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Coin</label>
              <select
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-base focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
                value={coin}
                onChange={(e) => setCoin(e.target.value)}
              >
                {coins.map((c) => (
                  <option key={c.code} value={c.code}>{c.code} — {c.name}</option>
                ))}
              </select>
            </div>

            <div className="flex items-end gap-2">
              <label className="inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
                  checked={caseSensitive}
                  onChange={(e) => setCaseSensitive(e.target.checked)}
                />
                Case sensitive
              </label>
            </div>

            <div className="flex items-end gap-2">
              <label className="inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
                  checked={compressed}
                  onChange={(e) => setCompressed(e.target.checked)}
                />
                Compressed key (-F compressed)
              </label>
            </div>

            <div className="min-w-0">
              <label className="mb-1 block text-sm font-medium">Device</label>
              <select
                className="w-full max-w-full truncate rounded-md border border-input bg-background px-3 py-2 text-base focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
                value={selectedDev ?? ''}
                onChange={(e) => setSelectedDev(e.target.value === '' ? undefined : e.target.value)}
              >
                {devices.map((d) => (
                  <option key={d.id} value={d.devStr || ''}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end gap-2">
              <button
                className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                onClick={start}
                disabled={running || pattern.length < 1}
              >
                Start
              </button>
              <button
                className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-semibold shadow-sm transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
                onClick={stop}
                disabled={!running}
              >
                Stop
              </button>
            </div>
          </div>
        </div>

        <div className="mt-3 rounded-md border border-border bg-card p-3 font-mono text-sm">
          {running ? (
            <>
              Rate {rate.toLocaleString()}/s • Searched {total.toLocaleString()} • {prob != null ? `Prob ${prob.toFixed(1)}%` : ''}{' '}
              {eta50 != null ? `• 50% in ${eta50.toFixed(1)}s` : ''}
            </>
          ) : (
            'Idle'
          )}
          {pattern && <div className="text-xs text-muted-foreground">Est median: {estimate}</div>}
        </div>

        {found && (
          <div className="mt-3 rounded-md border border-border bg-card p-3">
            <div>
              Address: <code>{found.address}</code>
            </div>
            <div>
              WIF: <code>{found.wif}</code>
            </div>
            <div className="mt-2 text-xs text-muted-foreground">
              Share only the Address. Keep the WIF/Privkey offline. To use it, open a wallet that supports {coin}, choose “Import private key” (or “WIF”) and paste the value. Consider clearing your clipboard afterwards.
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
