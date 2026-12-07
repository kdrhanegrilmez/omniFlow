import { useState } from 'react'
import { Download } from 'lucide-react'
import { analytics, useResource } from './api'
import { Card, DataTable, LoadState } from './components'
import { pageColumns } from './Overview'
import { calendarDate, deviceLabel, duration, number, percent, time } from './format'

const paths = { key: 'path', label: 'Sayfa yolu', render: value => <span className="path">{value ?? 'Bilinmiyor'}</span> }
const count = (key, label) => ({ key, label, render: number, align: 'numeric' })
const eventTypes = ['page_view', 'click', 'mouse_move', 'scroll', 'rage_click', 'engagement', 'page_exit', 'conversion']
const eventName = type => ({
  page_view: 'Sayfa görüntüleme', click: 'Tıklama', mouse_move: 'Fare hareketi', scroll: 'Kaydırma',
  rage_click: 'Öfkeli tıklama', engagement: 'Etkileşim', page_exit: 'Sayfadan çıkış', conversion: 'Dönüşüm',
  view_product: 'Ürün görüntüleme', add_to_cart: 'Sepete ekleme', begin_checkout: 'Ödemeye geçiş',
  purchase: 'Satın alma', contact_cta_click: 'İletişim bağlantısına tıklama', contact_success: 'İletişim tamamlandı',
})[type] ?? type
const goalName = name => name == null ? '—' : eventName(name)
const conversionColumns = [
  count('sessions', 'Oturumlar'), count('converted_sessions', 'Dönüşüm sağlayan oturumlar'),
  { key: 'conversion_rate', label: 'Dönüşüm oranı', render: value => percent(value * 100), align: 'numeric' },
]
const reportTitles = { pages: 'Sayfa performansı', events: 'Olay kaydı', 'landing-pages': 'Açılış sayfaları' }

export function PagesEvents({ project, filters, zone }) {
  const [tab, setTab] = useState('pages')
  const [type, setType] = useState('')
  const [offset, setOffset] = useState(0)
  const [path, setPath] = useState('')
  const limit = 25
  const scope = JSON.stringify([project.id, filters, path, type])
  const [pagingScope, setPagingScope] = useState(scope)
  const currentOffset = scope === pagingScope ? offset : 0
  const resource = useResource(analytics(project, tab, {
    ...filters, page_path: path, limit, ...(tab === 'events' ? { event_type: type, offset: currentOffset } : {}),
  }))
  const move = next => { setPagingScope(scope); setOffset(next) }
  return <Card title={reportTitles[tab]} action={tab === 'events' && (
    <a className="button secondary" href={analytics(project, 'export', {
      ...filters, page_path: path, event_type: type,
    })} download="omniflow-events.csv"><Download size={15} /> Export CSV</a>
  )}>
    <div className="report-controls">
      <div className="tabs" aria-label="Rapor">
        {[['pages', 'Sayfalar'], ['events', 'Olaylar'], ['landing-pages', 'Açılış sayfaları']].map(([value, label]) =>
          <button key={value} aria-pressed={tab === value} onClick={() => setTab(value)}>{label}</button>)}
      </div>
      <form className="inline-form" onSubmit={event => {
        event.preventDefault()
        setPath(new FormData(event.currentTarget).get('path').trim())
      }}>
        <input aria-label="Sayfa yolu" name="path" placeholder="Tüm yollar" pattern="/.*" maxLength={2048} />
        <button className="button secondary">Yolu uygula</button>
      </form>
      {tab === 'events' && <select aria-label="Olay türü" value={type} onChange={event => setType(event.target.value)}>
        <option value="">Tüm olay türleri</option>
        {eventTypes.map(value => <option value={value} key={value}>{eventName(value)}</option>)}
      </select>}
    </div>
    <LoadState resource={resource}>{data => tab === 'pages' ?
      <DataTable columns={[...pageColumns, count('visitors', 'Ziyaretçiler'), count('rage_clicks', 'Öfkeli tıklama dizisi')]}
        rows={data} rowKey={row => row.path} /> : tab === 'landing-pages' ?
      <DataTable columns={[paths, ...conversionColumns]} rows={data} rowKey={row => row.path ?? ''} /> : <>
        <div className="event-totals">{data.totals.map(item => <span key={item.type}>{eventName(item.type)} <b>{number(item.count)}</b></span>)}</div>
        <DataTable columns={[
          { key: 'type', label: 'Olay', render: value => <span className="event-type">{eventName(value)}</span> },
          paths, { key: 'goal', label: 'Hedef', render: goalName },
          { key: 'occurred_at', label: 'Olay zamanı', render: value => `${calendarDate(new Date(value), zone)} · ${time(value, zone)}` },
        ]} rows={data.items} rowKey={row => row.id} />
        {data.total > limit && <div className="pagination">
          <button className="button secondary" disabled={!currentOffset} onClick={() => move(currentOffset - limit)}>Önceki</button>
          <span>{number(currentOffset + 1)}–{number(currentOffset + data.items.length)} / {number(data.total)}</span>
          <button className="button secondary" disabled={currentOffset + limit >= data.total || currentOffset + limit > 10000}
            onClick={() => move(currentOffset + limit)}>Sonraki</button>
        </div>}
      </>}</LoadState>
  </Card>
}

function Stat({ label, value }) {
  return <div className="stat"><span>{label}</span><strong>{value}</strong></div>
}

export function RageClicks({ project, filters }) {
  const resource = useResource(analytics(project, 'behavior', filters))
  return <Card title="Öfkeli tıklamalar">
    <p className="report-note">Bir saniye içinde birbirine yakın üç tıklama bir dizi oluşturur. Oran, en az bir dizi kaydedilen oturumların payıdır.</p>
    <LoadState resource={resource}>{data => <>
      <div className="stats">
        <Stat label="Diziler" value={number(data.episodes)} /><Stat label="Etkilenen oturumlar" value={number(data.affected_sessions)} />
        <Stat label="Öfkeli tıklama oranı" value={data.rate == null ? '—' : `${number(data.rate * 100)}%`} />
      </div>
      <DataTable columns={[paths, count('episodes', 'Diziler'), count('affected_sessions', 'Etkilenen oturumlar')]}
        rows={data.top_paths} rowKey={row => row.path} />
    </>}</LoadState>
  </Card>
}

export function Devices({ project, filters }) {
  const resource = useResource(analytics(project, 'devices', filters))
  return <Card title="Cihaza göre oturumlar">
    <p className="report-note">Cihaz türü, oturumun başındaki tarayıcı genişliğinden tahmin edilir.</p>
    <LoadState resource={resource}>{data => <DataTable columns={[
      { key: 'device', label: 'Cihaz', render: deviceLabel }, count('sessions', 'Oturumlar'),
    ]} rows={data} rowKey={row => row.device} />}</LoadState>
  </Card>
}

export function Audience({ project, filters }) {
  const resource = useResource(analytics(project, 'audience', filters))
  return <Card title="Ziyaretçiler">
    <p className="report-note">Ziyaretçiler, seçili dönemde etkinliği olan benzersiz tarayıcı kimlikleridir.</p>
    <LoadState resource={resource}>{data => <div className="stats">
      <Stat label="Toplam ziyaretçi" value={number(data.visitors)} />
      <Stat label="Yeni ziyaretçi" value={number(data.new_visitors)} />
      <Stat label="Geri dönen ziyaretçi" value={number(data.returning_visitors)} />
    </div>}</LoadState>
  </Card>
}

export function Acquisition({ project, filters }) {
  const resource = useResource(analytics(project, 'acquisition', filters))
  return <Card title="Kaynağa göre oturumlar">
    <p className="report-note">Kaynak, oturumun ilk sayfasındaki kampanya etiketi veya yönlendiren siteye göre belirlenir.</p>
    <LoadState resource={resource}>{data => <DataTable columns={[
      { key: 'source', label: 'Kaynak' }, { key: 'medium', label: 'Kanal' },
      { key: 'campaign', label: 'Kampanya', render: value => value ?? '—' }, ...conversionColumns,
    ]} rows={data} rowKey={row => JSON.stringify([row.source, row.medium, row.campaign])} />}</LoadState>
  </Card>
}

export function Engagement({ project, filters }) {
  const resource = useResource(analytics(project, 'engagement', filters))
  return <Card title="Ölçülen etkileşim">
    <p className="report-note">Aktif süre, sayfa görüntülemesinin başlangıç gününe yazılır. Kaydırma derinliği, dönemde her görüntüleme için ulaşılan en uzak noktadır.</p>
    <LoadState resource={resource}>{data => <div className="stats">
      <Stat label="Ort. aktif süre" value={duration(data.avg_active_duration_ms)} />
      <Stat label="Süre ölçülen görüntüleme" value={number(data.active_samples)} />
      <Stat label="Ort. kaydırma derinliği" value={percent(data.avg_scroll_percent)} />
      <Stat label="Kaydırma ölçülen görüntüleme" value={number(data.scroll_samples)} />
    </div>}</LoadState>
  </Card>
}

export function Journeys({ project, filters }) {
  const resource = useResource(analytics(project, 'journeys', filters))
  return <Card title="En sık sayfa geçişleri">
    <p className="report-note">Geçişler aynı oturumdaki ardışık görüntülemeleri gösterir. Yenilemeler aynı sayfaya geçiş olarak görünebilir.</p>
    <LoadState resource={resource}>{data => <DataTable columns={[
      { ...paths, key: 'source', label: 'Kaynak sayfa' }, { ...paths, key: 'destination', label: 'Hedef sayfa' },
      count('transitions', 'Geçişler'), count('sessions', 'Oturumlar'),
    ]} rows={data} rowKey={row => JSON.stringify([row.source, row.destination])} />}</LoadState>
  </Card>
}

export function Funnels({ project, filters }) {
  const [funnel, setFunnel] = useState('commerce')
  const resource = useResource(analytics(project, 'funnels', { ...filters, funnel }))
  return <Card title="Dönüşüm hunisi">
    <div className="report-controls">
      <select aria-label="Huni" value={funnel} onChange={event => setFunnel(event.target.value)}>
        <option value="commerce">E-ticaret</option><option value="contact">İletişim</option>
      </select>
    </div>
    <p className="report-note">Oturum, bir önceki adımdan sonra sıradaki hedef kaydedildiğinde ilerler. Tamamlama oranı ilk adıma ulaşan oturumlar üzerinden hesaplanır.</p>
    <LoadState resource={resource}>{data => <DataTable columns={[
      { key: 'goal', label: 'Hedef', render: value => <span className="capitalize">{goalName(value)}</span> },
      count('sessions', 'Oturumlar'), count('drop_off', 'Ayrılan oturum'),
      { key: 'completion_rate', label: 'Tamamlama', render: value => percent(value == null ? null : value * 100), align: 'numeric' },
    ]} rows={data} rowKey={row => row.goal} />}</LoadState>
  </Card>
}
