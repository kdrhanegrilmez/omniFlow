import { useState } from 'react'
import { LogIn, ShieldCheck } from 'lucide-react'
import { request, useResource } from './api'
import { Card, Empty, LoadState, Logo } from './components'

export function submitJSON(url, method, data) {
  return request(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
}

function CredentialsForm({ setup, account, done, cancel }) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const title = account ? 'Parola değiştir' : setup ? 'Yönetici hesabını kur' : 'Oturum aç'
  const submit = async event => {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    setSaving(true)
    setError('')
    try {
      const user = await submitJSON(account ? '/api/auth/password' : setup ? '/api/auth/setup' : '/api/auth/login', 'POST', data)
      done(user)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setSaving(false)
    }
  }
  return <Card title={title}>
    {setup && <p className="report-note">İlk hesap <strong>admin</strong> adıyla açılır. Yerel kurulum kodunu girip kendi parolanızı belirleyin.</p>}
    {account?.must_change_password && <p className="report-note">Projelerinize erişmek için geçici parolanızı değiştirin.</p>}
    <form className="project-form" onSubmit={submit}>
      {setup ? <label>Kurulum kodu<input name="code" type="password" autoComplete="off" required /></label> :
        account ? <label>Mevcut parola<input name="current_password" type="password" autoComplete="current-password" required /></label> :
        <label>Kullanıcı adı<input name="username" autoComplete="username" minLength={3} maxLength={64} required /></label>}
      <label>{account || setup ? 'Yeni parola' : 'Parola'}<input name="password" type="password"
        autoComplete={account || setup ? 'new-password' : 'current-password'}
        minLength={account || setup ? 12 : 1} maxLength={128} required /></label>
      {(account || setup) && <p className="muted">En az 12 karakter kullanın.</p>}
      {error && <p role="alert" className="negative">{error}</p>}
      <div className="form-actions">
        <button className="button primary" disabled={saving}><LogIn size={15} />{saving ? 'İşleniyor…' : title}</button>
        {cancel && <button className="button secondary" type="button" onClick={cancel}>Oturumu kapat</button>}
      </div>
    </form>
  </Card>
}

export function AuthScreen({ account, done, logout }) {
  const setup = useResource(account ? null : '/api/auth/setup')
  return <main className="auth-shell">
    <div className="brand"><Logo /><span>OmniFlow</span></div>
    {account ? <CredentialsForm account={account} done={done} cancel={logout} /> :
      <LoadState resource={setup}>{data => data.required && !data.code_configured ?
        <Card title="İlk kurulum"><p className="report-note">Kurulum kodu oluşturmak için <code>python -m app.setup_token</code> komutunu backend klasöründe çalıştırın.</p>
          <div className="project-form"><button type="button" className="button secondary" onClick={setup.retry}>Yenile</button></div></Card> :
        <CredentialsForm setup={data.required} done={done} />}</LoadState>}
  </main>
}

export function AccountPassword({ account, done }) {
  return <CredentialsForm account={account} done={done} />
}

function OwnerForm({ owner, projects, saved }) {
  const [selected, setSelected] = useState(owner?.project_ids ?? [])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const submit = async event => {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    const password = values.get('password')
    const data = owner ? { is_active: values.has('active'), project_ids: selected } :
      { username: values.get('username'), password, project_ids: selected }
    if (owner && password) data.password = password
    setSaving(true)
    setError('')
    try {
      const result = await submitJSON(owner ? `/api/accounts/${owner.id}` : '/api/accounts', owner ? 'PATCH' : 'POST', data)
      form.reset()
      if (!owner) setSelected([])
      saved(result)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setSaving(false)
    }
  }
  return <Card title={owner ? `${owner.username} hesabı` : 'Proje sahibi ekle'}>
    <form className="project-form" onSubmit={submit}>
      {!owner && <label>Kullanıcı adı<input name="username" autoComplete="off" required minLength={3} maxLength={64} /></label>}
      <label>{owner ? 'Yeni geçici parola (isteğe bağlı)' : 'Geçici parola'}
        <input name="password" type="password" minLength={12} maxLength={128} required={!owner} autoComplete="new-password" />
      </label>
      {owner && <label className="checkbox"><input name="active" type="checkbox" defaultChecked={owner.is_active} /> Hesaba giriş izni ver</label>}
      <fieldset className="project-permissions">
        <legend>Erişebildiği projeler</legend>
        {projects.map(project => <label className="checkbox" key={project.id}>
          <input type="checkbox" checked={selected.includes(project.id)} onChange={event => {
            const enabled = event.target.checked
            setSelected(ids => enabled ? [...ids, project.id] : ids.filter(id => id !== project.id))
          }} /> {project.name}
        </label>)}
        {!projects.length && <p className="muted">Henüz atanabilecek proje yok.</p>}
      </fieldset>
      {error && <p role="alert" className="negative">{error}</p>}
      <div className="form-actions">
        <button className="button primary" disabled={saving}>{saving ? 'Kaydediliyor…' : owner ? 'Yetkileri kaydet' : 'Hesap oluştur'}</button>
      </div>
    </form>
  </Card>
}

export function UserManagement({ projects }) {
  const [version, setVersion] = useState(0)
  const [selected, setSelected] = useState(null)
  const [notice, setNotice] = useState('')
  const accounts = useResource('/api/accounts', { version })
  const saved = result => {
    setSelected(result.id)
    setVersion(value => value + 1)
    setNotice(`${result.username} hesabı kaydedildi.`)
  }
  return <>
    {notice && <p role="status" className="positive account-notice">{notice}</p>}
    <div className="detail-grid settings-grid">
      <Card title="Kullanıcılar" action={<span className="summary-icon"><ShieldCheck size={17} /></span>}>
        <LoadState resource={accounts}>{data => <div className="project-list">
          {data.map(user => <button type="button" key={user.id} className={`project-row ${selected === user.id ? 'selected' : ''}`}
            disabled={user.role === 'admin'} onClick={() => { setSelected(user.id); setNotice('') }}>
            <span><strong>{user.username}</strong><small>{user.role === 'admin' ? 'Yönetici · Tüm projeler' : `Proje sahibi · ${user.project_ids.length} proje`}</small></span>
            <span className={`project-status ${user.is_active ? 'active' : ''}`}>{user.is_active ? 'Etkin' : 'Kapalı'}</span>
          </button>)}
        </div>}</LoadState>
      </Card>
      <OwnerForm projects={projects} saved={saved} />
      {selected && accounts.data?.find(user => user.id === selected) &&
        <OwnerForm key={`${selected}:${version}`} owner={accounts.data.find(user => user.id === selected)} projects={projects} saved={saved} />}
      {!selected && <Empty compact title="Yetkileri düzenlemek için bir proje sahibi seçin" />}
    </div>
  </>
}
