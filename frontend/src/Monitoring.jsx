import { useEffect, useRef, useState } from 'react'
import { ExternalLink, MousePointer2, Radio, Search, UserRound } from 'lucide-react'
import { analytics, useResource } from './api'
import { Card, Empty, LoadState } from './components'
import { number } from './format'
import { projectPage, usePagePreview } from './PagePreview'

const kinds = {
  page_view: 'Sayfa açıldı', click: 'Tıklandı', rage_click: 'Hızlı tıklama dizisi', conversion: 'Dönüşüm',
}
const liveOptions = { polling: 2500, keepDataOnError: true }
const visitorLabel = id => id.slice(0, 8).toUpperCase()
const timestamp = (value, zone) => new Intl.DateTimeFormat('tr-TR', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: zone,
}).format(new Date(value))

function SiteActivity({ project, event, visitorId, selectVisitor }) {
  const path = event?.path || '/'
  const preview = usePagePreview(project.id, path, event?.viewport_width, event?.viewport_height)
  const [naturalSize, setNaturalSize] = useState(null)
  const scroll = useRef(null)
  const marker = useRef(null)
  const href = projectPage(project, preview.fallback ? '/' : path)
  const hasPoint = event?.page_x != null && event?.page_y != null && event.page_width > 0 && event.page_height > 0
  const x = hasPoint ? Math.min(100, Math.max(0, 100 * event.page_x / event.page_width)) : 0
  const y = hasPoint ? Math.min(100, Math.max(0, 100 * event.page_y / event.page_height)) : 0
  const mismatch = !preview.fallback && hasPoint && naturalSize && naturalSize.source === preview.source && (
    Math.abs(naturalSize.width - event.page_width) > 4 || Math.abs(naturalSize.height - event.page_height) > event.page_height * .04
  )
  useEffect(() => {
    if (marker.current && scroll.current) {
      scroll.current.scrollTop = Math.max(0, marker.current.offsetTop - scroll.current.clientHeight / 2)
    } else if (scroll.current) {
      scroll.current.scrollTop = 0
    }
  }, [event?.id, naturalSize?.source, preview.source])

  return <Card title="Site ve tıklama konumu" action={href && <a className="text-link" href={href}
    target="_blank" rel="noreferrer">{preview.fallback ? 'Ana sayfayı aç' : 'Sayfayı aç'} <ExternalLink size={14} /></a>}>
    <div className="monitor-page-meta">
      <span className="path">{path}</span>
      {event && <span>{kinds[event.type]}</span>}
      {hasPoint && <span>{number(Math.round(event.page_x))}, {number(Math.round(event.page_y))} px</span>}
      {event && !visitorId && <button type="button" className="text-link" onClick={() => selectVisitor(event.visitor_id)}>
        #{visitorLabel(event.visitor_id)} ziyaretçisini izle
      </button>}
    </div>
    {event?.target_path && <p className="report-note">Bağlantı hedefi <span className="path">{event.target_path}</span></p>}
    {event?.next_path && <p className="report-note">Hemen ardından açılan sayfa <span className="path">{event.next_path}</span></p>}
    {preview.loading && <div className="skeleton small" role="status" aria-label="Site görüntüsü hazırlanıyor" />}
    {preview.error && <Empty compact title="Site görüntüsü kullanılamıyor">
      {path.includes(':id') ? 'Eski olayda ürün adresi genelleştirilmiş. Yeni ürün ziyaretleri tam adresle görünür.' : preview.error}
    </Empty>}
    {preview.fallback && <p className="report-note">Olayın sayfası açılmadığı için site ana sayfası gösteriliyor.</p>}
    {preview.source && <div className="monitor-preview-scroll" ref={scroll}>
      <div className="monitor-preview">
        <img src={preview.source} alt="İzlenen web sayfası" onLoad={load => {
          setNaturalSize({ source: preview.source, width: load.currentTarget.naturalWidth, height: load.currentTarget.naturalHeight })
        }} />
        {hasPoint && !preview.fallback && <span className="monitor-marker" ref={marker} style={{ left: `${x}%`, top: `${y}%` }}
          role="img" aria-label="Tıklanan nokta"><MousePointer2 size={16} /></span>}
      </div>
    </div>}
    {mismatch && <p className="report-note monitor-alignment">Sayfa boyutu değişmiş. İşaretin konumu yaklaşık.</p>}
  </Card>
}

function VisitorSelector({ project, filters, visitorId, selectVisitor }) {
  const [search, setSearch] = useState('')
  const [prefix, setPrefix] = useState('')
  const [copied, setCopied] = useState(false)
  const visitors = useResource(analytics(project, 'monitoring/visitors', { ...filters, search: prefix, limit: 50 }), liveOptions)
  return <div className="monitor-filters">
    <form className="inline-form" onSubmit={event => {
      event.preventDefault()
      setPrefix(search.trim().toLowerCase())
    }}>
      <input aria-label="Ziyaretçi kimliği ara" placeholder="Ziyaretçi kimliği" value={search}
        onChange={event => setSearch(event.target.value)} minLength={3} maxLength={36} pattern="[0-9a-fA-F\-]+" />
      <button className="button secondary"><Search size={15} /> Ara</button>
    </form>
    <label className="monitor-select">Ziyaretçi<select aria-label="Ziyaretçi" value={visitorId} onChange={event => {
      setCopied(false)
      selectVisitor(event.target.value)
    }}>
      <option value="">Tüm ziyaretçiler</option>
      {visitorId && !visitors.data?.some(visitor => visitor.id === visitorId) &&
        <option value={visitorId}>#{visitorLabel(visitorId)}</option>}
      {(visitors.data ?? []).map(visitor => <option key={visitor.id} value={visitor.id}>
        #{visitorLabel(visitor.id)} · {number(visitor.clicks)} tıklama
      </option>)}
    </select></label>
    {visitorId && <div className="monitor-id">
      <span className="path">{visitorId}</span>
      <button type="button" className="button secondary" onClick={async () => {
        try { await navigator.clipboard.writeText(visitorId); setCopied(true) } catch { setCopied(false) }
      }}>{copied ? 'Kopyalandı' : 'Kimliği kopyala'}</button>
    </div>}
  </div>
}

export function Monitoring({ project, filters, zone }) {
  const [visitorId, setVisitorId] = useState('')
  const [type, setType] = useState('')
  const [selection, setSelection] = useState(null)
  const feed = analytics(project, 'monitoring', {
    ...filters, visitor_id: visitorId, event_type: type, limit: 60,
  })
  const events = useResource(feed, liveOptions)
  const chosen = selection?.feed === feed ? selection.event : null
  const active = chosen ? events.data?.find(event => event.id === chosen.id) ?? chosen : events.data?.[0]
  const changeVisitor = id => {
    setVisitorId(id)
    setSelection(null)
  }
  return <>
    <Card title="Ziyaretçi takibi" action={<span className="heatmap-live"><i aria-hidden="true" /> Canlı</span>}>
      <VisitorSelector project={project} filters={filters} visitorId={visitorId} selectVisitor={changeVisitor} />
    </Card>
    <div className="monitor-grid">
      <SiteActivity project={project} event={active} visitorId={visitorId} selectVisitor={changeVisitor} />
      <Card title="Etkinlik akışı" action={chosen && <button type="button" className="button secondary"
        onClick={() => setSelection(null)}><Radio size={15} /> Canlı takibe dön</button>}>
        <div className="monitor-stream-controls">
          <select aria-label="İzlenen olay türü" value={type} onChange={event => { setType(event.target.value); setSelection(null) }}>
            <option value="">Tüm olaylar</option>
            {Object.entries(kinds).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
          </select>
          {events.refreshError && <span className="negative">Bağlantı bekleniyor</span>}
        </div>
        <LoadState resource={events} compact>{data => data.length ? <ol className="monitor-feed" aria-label="Ziyaretçi olayları">
          {data.map(event => <li key={event.id}>
            <button type="button" className={`monitor-event ${event.id === active?.id ? 'selected' : ''}`}
              aria-pressed={event.id === active?.id} onClick={() => setSelection({ feed, event })}>
              <span><strong>{kinds[event.type]}</strong><time dateTime={event.occurred_at}>{timestamp(event.occurred_at, zone)}</time></span>
              <span className="path">{event.path}{event.next_path ? ` → ${event.next_path}` : ''}</span>
              <span><UserRound size={13} /><small>#{visitorLabel(event.visitor_id)}</small></span>
            </button>
          </li>)}
        </ol> : <Empty compact title="Bu filtreye uygun etkinlik yok" />}</LoadState>
      </Card>
    </div>
  </>
}
