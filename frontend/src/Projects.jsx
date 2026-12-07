import { useState } from 'react'
import { Check, Code2, Copy, ExternalLink, FolderKanban } from 'lucide-react'
import { Link } from 'react-router-dom'
import { request } from './api'
import { Card, Empty, ReportLink } from './components'

export function Projects({ items, project, onChange, onSelect, pending, admin }) {
  return <div className="detail-grid settings-grid">
    <Card title="Projeler">
      <div className="project-list">
        {items.map(item => <button className={`project-row ${project?.id === item.id ? 'selected' : ''}`}
          type="button" key={item.id} onClick={() => onSelect(item.id)} aria-pressed={project?.id === item.id}>
          <span className="summary-icon"><FolderKanban size={17} /></span>
          <span><strong>{item.name}</strong><small>{item.website_url}</small></span>
          <span className={`project-status ${item.is_active ? 'active' : ''}`}>{item.is_active ? 'Etkin' : 'Duraklatıldı'}</span>
        </button>)}
        {!items.length && <Empty title={pending ? 'Projeler yükleniyor…' : 'Henüz proje yok'} compact />}
      </div>
    </Card>
    {project && <ProjectForm key={JSON.stringify([project.id, project.name, project.is_active])} project={project} onChange={onChange} />}
    {admin && <ProjectForm onChange={onChange} />}
  </div>
}

function ProjectForm({ project, onChange }) {
  const [origin, setOrigin] = useState('')
  const [error, setError] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [saved, setSaved] = useState(false)
  const submit = async event => {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    setWaiting(true)
    setError('')
    setSaved(false)
    try {
      const url = project ? `/api/projects/${project.id}` : '/api/projects'
      const item = await request(url, {
        method: project ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(project ? {
          name: values.get('name'), is_active: values.has('active'),
        } : { name: values.get('name'), website_url: origin }),
      })
      if (!project) { form.reset(); setOrigin('') }
      setSaved(true)
      onChange(item)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setWaiting(false)
    }
  }
  return <Card title={project ? 'Proje ayarları' : 'Proje oluştur'}>
    <form className="project-form" onSubmit={submit}>
      <label>Ad<input name="name" defaultValue={project?.name} maxLength={150} required placeholder="Site adı" /></label>
      <label>Web sitesi adresi<input type="url" name="website" placeholder="https://magazaniz.example" required
        value={project?.website_url ?? origin} onChange={event => setOrigin(event.target.value)} readOnly={Boolean(project)} /></label>
      {!project && <button type="button" className="text-link use-origin" onClick={() => setOrigin(window.location.origin)}>Yerel demo adresini kullan</button>}
      {project && <label className="checkbox"><input type="checkbox" name="active" defaultChecked={project.is_active} /> Takip olaylarını kabul et</label>}
      <div className="form-actions">
        <button className="button primary" disabled={waiting}>{waiting ? 'Kaydediliyor…' : project ? 'Değişiklikleri kaydet' : 'Proje oluştur'}</button>
        {project && <ReportLink to="/sdk">Takip kurulumu</ReportLink>}
        {saved && <span role="status" className="positive">Kaydedildi</span>}
      </div>
      {error && <p role="alert" className="negative">{error}</p>}
    </form>
  </Card>
}

export function TrackingSDK({ project }) {
  const [copied, setCopied] = useState('')
  if (!project) return <Empty title="Bir proje seçin"><Link className="text-link" to="/projects">Proje oluştur</Link></Empty>
  const asset = `${window.location.origin}/omniflow.js`
  const snippet = `<script src="${asset}"></script>
<script>
  // Call this function after your user grants analytics consent.
  function enableAnalytics() {
    window.OmniFlow.start({
      trackingKey: "${project.tracking_key}",
      endpoint: "${window.location.origin}/api/track/events",
      consentGranted: true
    });
  }

  function disableAnalytics() {
    window.OmniFlow.stop();
  }
</script>`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(snippet)
      setCopied(project.id)
    } catch {
      setCopied('failed')
    }
  }
  return <div className="sdk-stack">
    <Card title="Tarayıcı SDK’sını kur" action={<span className="summary-icon"><Code2 size={17} /></span>}>
      <p className="report-note">SDK’yı <strong>{project.website_url}</strong> adresine kurun. Kullanıcı izin verdiğinde enable, izni geri aldığında disable işlevini çağırın.</p>
      <div className="snippet">
        <button className="button secondary" onClick={copy}>{copied === project.id ? <Check size={15} /> : <Copy size={15} />}
          {copied === project.id ? 'Kopyalandı' : 'Kodu kopyala'}</button>
        <pre><code>{snippet}</code></pre>
      </div>
      {copied === 'failed' && <p className="report-note" role="alert">Panoya erişilemedi. Kodu seçip kopyalayabilirsiniz.</p>}
      <div className="card-footer"><a href={asset} download="omniflow.js" className="text-link">SDK’yı indir</a>
        <a className="text-link" href="/demo.html" target="_blank" rel="noreferrer">Yerel demoyu aç <ExternalLink size={14} /></a>
      </div>
    </Card>
  </div>
}
