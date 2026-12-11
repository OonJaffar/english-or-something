import { useEffect, useState } from 'react'
import { Ban, RefreshCw, ShieldCheck, Trash2, Users } from 'lucide-react'

type ManagedAccount = { id: string; name: string; email: string; age?: number; createdAt: string; bannedAt: string | null }

async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = { ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(init.headers || {}) }
  const response = await fetch(url, { ...init, headers })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Could not update this account.')
  return result as T
}

export default function AdminAccounts() {
  const [accounts, setAccounts] = useState<ManagedAccount[]>([])
  const [busyId, setBusyId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function loadAccounts() {
    setLoading(true)
    setError('')
    try { setAccounts(await api<ManagedAccount[]>('/api/admin/accounts')) }
    catch (caught) { setError((caught as Error).message) }
    finally { setLoading(false) }
  }

  useEffect(() => { void loadAccounts() }, [])

  async function changeBan(account: ManagedAccount) {
    const banned = !account.bannedAt
    if (banned && !window.confirm('Ban ' + account.name + '? They will be signed out and blocked from signing in.')) return
    setBusyId(account.id)
    setError('')
    setNotice('')
    try {
      await api('/api/admin/accounts/' + encodeURIComponent(account.id) + '/ban', { method: 'POST', body: JSON.stringify({ banned }) })
      await loadAccounts()
      setNotice(account.name + (banned ? ' has been banned.' : ' can sign in again.'))
    } catch (caught) { setError((caught as Error).message) }
    finally { setBusyId('') }
  }

  async function removeAccount(account: ManagedAccount) {
    if (!window.confirm('Permanently remove ' + account.name + ' and their course access? Used course codes will remain used.')) return
    setBusyId(account.id)
    setError('')
    setNotice('')
    try {
      await api('/api/admin/accounts/' + encodeURIComponent(account.id), { method: 'DELETE' })
      setAccounts(current => current.filter(item => item.id !== account.id))
      setNotice(account.name + ' and their account access were removed.')
    } catch (caught) { setError((caught as Error).message) }
    finally { setBusyId('') }
  }

  return <section className="admin-account-management" aria-label="Student accounts">
    <div className="admin-account-heading"><div><span className="form-kicker">04 / STUDENT ACCESS</span><h3>Manage accounts</h3></div><button className="admin-account-refresh" onClick={() => void loadAccounts()} disabled={loading || !!busyId} aria-label="Refresh student accounts"><RefreshCw size={15} /></button></div>
    <p className="admin-account-intro">Ban an account to block sign-in, or remove it permanently with its course access.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="form-success" role="status"><ShieldCheck size={15} /> {notice}</p>}
    {loading ? <p className="admin-account-empty">Loading student accounts…</p> : accounts.length ? <div className="admin-account-list">{accounts.map(account => <article className={'admin-account-row' + (account.bannedAt ? ' admin-account-banned' : '')} key={account.id}>
      <span className="admin-account-avatar"><Users size={15} /></span>
      <div className="admin-account-details"><strong>{account.name}</strong><span>{account.email}</span><small>Joined {new Date(account.createdAt).toLocaleDateString()}{account.age ? ' · Age ' + account.age : ''}</small></div>
      {account.bannedAt && <span className="admin-account-status">Banned</span>}
      <div className="admin-account-actions"><button onClick={() => void changeBan(account)} disabled={!!busyId} aria-label={(account.bannedAt ? 'Unban ' : 'Ban ') + account.name}>{account.bannedAt ? <ShieldCheck size={14} /> : <Ban size={14} />}{account.bannedAt ? 'Unban' : 'Ban'}</button><button className="admin-account-remove" onClick={() => void removeAccount(account)} disabled={!!busyId} aria-label={'Remove ' + account.name}><Trash2 size={14} />Remove</button></div>
    </article>)}</div> : <p className="admin-account-empty">No student accounts yet.</p>}
    <p className="admin-account-footnote">Removing an account does not restore course codes it already used.</p>
  </section>
}
