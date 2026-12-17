import { useState } from 'react'
import { Check, Code2, Copy, ExternalLink, FolderKanban, PlugZap } from 'lucide-react'
import { Link } from 'react-router-dom'
import { request, useResource } from './api'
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
    {project && <ProjectForm key={JSON.stringify([project.id, project.name, project.is_active, project.allowed_origins, project.preview_enabled])} project={project} onChange={onChange} />}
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
        body: JSON.stringify({
          name: values.get('name'),
          allowed_origins: String(values.get('origins')).split(/[\s,]+/).filter(Boolean),
          preview_enabled: values.has('preview'),
          ...(project ? { is_active: values.has('active') } : { website_url: origin }),
        }),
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
      <label>Ek adresler<textarea name="origins" rows={2} defaultValue={project?.allowed_origins.join('\n')}
        placeholder="http://localhost:3001" /></label>
      <p className="report-note">Her satıra bir adres. Aynı porttaki localhost ve 127.0.0.1 otomatik olarak eşdeğer sayılır.</p>
      <label className="checkbox"><input type="checkbox" name="preview" defaultChecked={project?.preview_enabled ?? true} />
        Isı haritası ve canlı izleme için sayfa önizlemesi al</label>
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

const ago = value => {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(value)) / 1000))
  if (seconds < 60) return `${seconds} sn önce`
  if (seconds < 3600) return `${Math.round(seconds / 60)} dk önce`
  if (seconds < 86400) return `${Math.round(seconds / 3600)} sa önce`
  return new Date(value).toLocaleString('tr-TR')
}

function ConnectionStatus({ project }) {
  const status = useResource(`/api/projects/${project.id}/status`, { polling: 3000, keepDataOnError: true })
  const data = status.data
  return <Card title="Bağlantı durumu" action={<span className="summary-icon"><PlugZap size={17} /></span>}>
    <div className="connection-status">
      <span className={`connection-dot ${data?.connected ? 'on' : ''}`} aria-hidden="true" />
      <div>
        <strong>{!data ? 'Kontrol ediliyor…' : data.connected ? 'Site veri gönderiyor' : data.last_event_at ? 'Son 5 dakikada veri yok' : 'Henüz veri gelmedi'}</strong>
        {data?.last_event_at && <p className="report-note">
          Son olay {ago(data.last_event_at)} · {data.last_event_type} · <span className="path">{data.last_page_path}</span>
          {data.connected && <> · son 5 dk: {data.events_last_5_minutes} olay, {data.visitors_last_5_minutes} ziyaretçi</>}
        </p>}
      </div>
    </div>
    {data && !data.connected && <ul className="connection-checklist">
      <li>Sitenin geliştirme sunucusu açık mı? Siteyi <span className="path">{project.website_url}</span> adresinden açıp birkaç kez tıklayın.</li>
      <li>Kabul edilen adresler: {project.origins.map(origin => <span className="path" key={origin}>{origin} </span>)}</li>
      <li>Bu panel (<span className="path">{window.location.origin}</span>) açık olmalı. SDK ve olay API’si buradan sunuluyor.</li>
      <li>Tarayıcı konsolunda <span className="path">[OmniFlow] SDK initialized</span> satırını arayın.</li>
      {!project.is_active && <li className="negative">Proje duraklatılmış, olaylar reddediliyor.</li>}
    </ul>}
    {status.refreshError && <p className="report-note negative" role="alert">{status.refreshError}</p>}
  </Card>
}

function setupGuides(project) {
  const asset = `${window.location.origin}/omniflow.js`
  const key = project.tracking_key
  return {
    html: {
      label: 'HTML',
      intro: 'Her sayfanın <head> bölümüne tek satır ekleyin. SDK yüklenince kendiliğinden başlar.',
      files: [['index.html', `<script src="${asset}"
        data-tracking-key="${key}"
        data-ignore-paths="/hesap,/odeme"
        async></script>`]],
      note: 'Önce izin almak için data-auto-start="false" ekleyin ve izin verildiğinde OmniFlow.enable(), geri alındığında OmniFlow.disable() çağırın.',
    },
    next: {
      label: 'Next.js',
      intro: 'App Router projesinde bir bileşen ve iki ortam değişkeni yeterli. Ayarlar .env.local dosyasında kalır, kaynak kodda anahtar bulunmaz.',
      files: [
        ['.env.local', `NEXT_PUBLIC_OMNIFLOW_SDK_URL=${asset}
NEXT_PUBLIC_OMNIFLOW_TRACKING_KEY=${key}`],
        ['src/app/OmniFlowAnalytics.jsx', `import Script from 'next/script'

const src = process.env.NEXT_PUBLIC_OMNIFLOW_SDK_URL
const trackingKey = process.env.NEXT_PUBLIC_OMNIFLOW_TRACKING_KEY

export default function OmniFlowAnalytics() {
  if (!src || !trackingKey) return null
  return <Script src={src} strategy="afterInteractive"
    data-tracking-key={trackingKey} data-ignore-paths="/hesap,/odeme,/yonetim" />
}`],
        ['src/app/layout.jsx', `import OmniFlowAnalytics from './OmniFlowAnalytics'

// <body> içine bir kez ekleyin:
<body>
  {children}
  <OmniFlowAnalytics />
</body>`],
      ],
      note: '.env.local değiştikten sonra npm run dev sürecini yeniden başlatın. Takibi kapatmak için iki değişkenden birini silmeniz yeterli.',
    },
    vite: {
      label: 'React / Vite',
      intro: 'Vite, index.html içindeki %VITE_…% değerlerini .env.local dosyasından doldurur.',
      files: [
        ['.env.local', `VITE_OMNIFLOW_SDK_URL=${asset}
VITE_OMNIFLOW_TRACKING_KEY=${key}`],
        ['index.html', `<script src="%VITE_OMNIFLOW_SDK_URL%"
        data-tracking-key="%VITE_OMNIFLOW_TRACKING_KEY%"
        data-ignore-paths="/hesabim,/odeme"
        async></script>`],
      ],
      note: '.env.local değiştikten sonra npm run dev sürecini yeniden başlatın.',
    },
  }
}

function CodeFile({ name, code }) {
  const [copied, setCopied] = useState('')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied('done')
    } catch {
      setCopied('failed')
    }
  }
  return <div className="code-file">
    <p className="code-file-name path">{name}</p>
    <div className="snippet">
      <button type="button" className="button secondary" onClick={copy}>{copied === 'done' ? <Check size={15} /> : <Copy size={15} />}
        {copied === 'done' ? 'Kopyalandı' : 'Kopyala'}</button>
      <pre><code>{code}</code></pre>
    </div>
    {copied === 'failed' && <p className="report-note" role="alert">Panoya erişilemedi. Kodu seçip kopyalayabilirsiniz.</p>}
  </div>
}

export function TrackingSDK({ project }) {
  const [framework, setFramework] = useState('next')
  if (!project) return <Empty title="Bir proje seçin"><Link className="text-link" to="/projects">Proje oluştur</Link></Empty>
  const guides = setupGuides(project)
  const guide = guides[framework]
  return <div className="sdk-stack">
    <ConnectionStatus project={project} />
    <Card title="Siteyi kaynak koduna bağla" action={<span className="summary-icon"><Code2 size={17} /></span>}>
      <p className="report-note"><strong>{project.name}</strong> sitesi <span className="path">{project.website_url}</span> adresinde
        çalışırken panel bu adresten gelen olayları kabul eder. Sitenin kullandığı yapıyı seçin.</p>
      <div className="report-controls"><div className="tabs" aria-label="Site yapısı">
        {Object.entries(guides).map(([key, item]) => <button key={key} type="button" aria-pressed={framework === key}
          onClick={() => setFramework(key)}>{item.label}</button>)}
      </div></div>
      <p className="report-note">{guide.intro}</p>
      {guide.files.map(([name, code]) => <CodeFile key={framework + name} name={name} code={code} />)}
      <p className="report-note">{guide.note}</p>
      <div className="card-footer"><a href="/omniflow.js" download="omniflow.js" className="text-link">SDK’yı indir</a>
        <a className="text-link" href="/demo.html" target="_blank" rel="noreferrer">Yerel demoyu aç <ExternalLink size={14} /></a>
      </div>
    </Card>
  </div>
}
