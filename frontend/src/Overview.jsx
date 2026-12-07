import { useId, useState } from 'react'
import { Activity, Clock3, Eye, MousePointer2, Users } from 'lucide-react'
import {
  Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { analytics, useResource } from './api'
import { Card, DataTable, Empty, LiveLabel, LoadState, ReportLink } from './components'
import { deviceLabel, duration, number, shortDate, time } from './format'

const metrics = [
  { key: 'visitors', label: 'Ziyaretçiler', icon: Users },
  { key: 'sessions', label: 'Oturumlar', icon: Activity },
  { key: 'avg_active_duration_ms', label: 'Ort. aktif süre', icon: Clock3, format: duration },
  { key: 'page_views', label: 'Sayfa görüntüleme', icon: Eye },
]

export const pageColumns = [
  { key: 'path', label: 'Sayfa yolu', render: value => <span className="path">{value}</span> },
  { key: 'page_views', label: 'Görüntüleme', render: number, align: 'numeric' },
  { key: 'clicks', label: 'Tıklama', render: number, align: 'numeric' },
]

function Trend({ data, compare, updated, zone }) {
  const [key, setKey] = useState('visitors')
  const gradient = useId()
  const metric = metrics.find(item => item.key === key)
  const format = metric.format || number
  const series = data.series.map((point, index) => ({
    date: point.date, current: point[key],
    prior: compare ? data.previous_series[index]?.[key] : null,
    priorDate: data.previous_series[index]?.date,
  }))
  const hasMeasurements = series.some(point => point.current != null || point.prior != null)
  return <Card className="trend-card">
    <div className="trend-heading">
      <h2>Trafik özeti</h2>
      {updated && <span className="muted trend-updated">Güncellendi {time(updated, zone)}</span>}
    </div>
    <div className="kpis" aria-label="Grafik ölçütü">
      {metrics.map(({ key: id, label, icon: Icon, format: formatter = number }) => {
        const change = data.changes[id]
        return <button key={id} type="button" className={`kpi ${key === id ? 'selected' : ''}`}
          aria-pressed={key === id} onClick={() => setKey(id)}>
          <span className="kpi-label"><Icon size={15} />{label}</span>
          <strong>{formatter(data.metrics[id])}</strong>
          {compare && <span className={`change ${change > 0 ? 'positive' : change < 0 ? 'negative' : ''}`}>
            {change == null ? '—' : `${change > 0 ? '↑ +' : change < 0 ? '↓ ' : ''}${number(change)}%`}
          </span>}
        </button>
      })}
    </div>
    {hasMeasurements ? <div className="trend-chart" role="img" aria-label={`Günlük ${metric.label.toLocaleLowerCase('tr-TR')} grafiği`}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={series} margin={{ top: 12, right: 14, left: 0, bottom: 0 }}>
          <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#dce7fd" stopOpacity={0.78} /><stop offset="100%" stopColor="#eaf0ff" stopOpacity={0.24} />
          </linearGradient></defs>
          <CartesianGrid vertical={false} stroke="#dfe6f0" strokeDasharray="4 5" />
          <XAxis dataKey="date" tickFormatter={shortDate} axisLine={false} tickLine={false} tickMargin={12} minTickGap={12} />
          <YAxis width={48} axisLine={false} tickLine={false} tickFormatter={format} allowDecimals={false} domain={[0, value => Math.max(value, key === 'avg_active_duration_ms' ? 1000 : 4)]} />
          <Tooltip labelFormatter={shortDate} formatter={(value, name, item) => [
            format(value), name === 'Önceki dönem' && item.payload.priorDate ? `Önceki · ${shortDate(item.payload.priorDate)}` : name,
          ]} />
          <Area dataKey="current" name={metric.label} type="linear" stroke="#245ddc" strokeWidth={3}
            fill={`url(#${gradient})`} dot={series.length === 1} isAnimationActive={false} />
          {compare && <Line dataKey="prior" name="Önceki dönem" type="linear" stroke="#91b1ed"
            strokeWidth={2} strokeDasharray="5 5" dot={series.length === 1} isAnimationActive={false} />}
        </ComposedChart>
      </ResponsiveContainer>
    </div> : <Empty title="Aktif süre ölçümü yok" />}
    <div className="legend">
      <span><i />{metric.label}</span>
      {compare && <span><i className="prior" />Önceki dönem</span>}
    </div>
    {data.data_status === 'no_data' && <div className="chart-empty">
      <span>Bu aralıkta etkinlik yok</span><ReportLink to="/sdk">Takip kurulumu</ReportLink>
    </div>}
  </Card>
}

export function RealtimeCard({ project, zone, full = false }) {
  const resource = useResource(analytics(project, 'realtime'), { polling: 12000 })
  return <Card className="realtime-card">
    <div className="realtime-heading"><LiveLabel /><span className="live-dot" aria-hidden="true" /></div>
    <LoadState resource={resource} compact>{data => <>
      <div className="live-count">{number(data.users)}</div>
      <p className="muted">Son 30 dakikadaki ziyaretçiler</p>
      <div className={`minute-chart ${full ? 'wide-chart' : ''}`} role="img" aria-label="Dakikadaki olay sayısı">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data.series} margin={{ left: 2, right: 2, top: 5, bottom: 0 }}>
            <Tooltip labelFormatter={value => time(value, zone)} formatter={number} cursor={{ fill: '#eff4ff' }} />
            <XAxis dataKey="minute" hide />
            <YAxis hide allowDecimals={false} domain={[0, value => Math.max(value, 1)]} />
            <Bar dataKey="events" name="Olaylar" fill="#245ddc" radius={[2, 2, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="realtime-axis"><span>30 dk önce</span><span>Şimdi</span></div>
      <div className="realtime-pages">
        <div className="mini-head"><h3>En etkin sayfalar</h3><span>Ziyaretçi</span></div>
        {data.top_pages.length ? data.top_pages.map(page => <div className="mini-row" key={page.path}>
          <span className="path">{page.path}</span><strong>{number(page.visitors)}</strong>
        </div>) : <p className="muted">Son 30 dakikada etkinlik yok</p>}
      </div>
      <div className="card-footer">
        <span className="muted">Güncellendi {time(data.updated_at, zone)}</span>
        {full ? <span className="muted">12 saniyede bir yenilenir</span> : <ReportLink to="/realtime">Canlı trafiği aç</ReportLink>}
      </div>
    </>}</LoadState>
  </Card>
}

export function Overview({ project, filters, zone, compare }) {
  const overview = useResource(analytics(project, 'overview', filters))
  const pages = useResource(analytics(project, 'pages', { ...filters, limit: 5 }))
  const behavior = useResource(analytics(project, 'behavior', { ...filters, limit: 3 }))
  const devices = useResource(analytics(project, 'devices', filters))
  const acquisition = useResource(analytics(project, 'acquisition', { ...filters, limit: 5 }))
  return <>
    <div className="overview-grid">
      <LoadState resource={overview}>{data => <Trend data={data} compare={compare} updated={overview.updated} zone={zone} />}</LoadState>
      <RealtimeCard project={project} zone={zone} />
    </div>
    <div className="detail-grid">
      <Card title="En çok görüntülenen sayfalar" action={<ReportLink to="/reports" />}>
        <LoadState resource={pages} compact>{data => <DataTable columns={pageColumns} rows={data} rowKey={row => row.path} />}</LoadState>
      </Card>
      <Card title="Davranış özeti" action={<ReportLink to="/rage-clicks" />}>
        <LoadState resource={behavior} compact>{data => <div className="summary-block">
          <span className="summary-icon"><MousePointer2 size={18} /></span>
          <div><strong>{number(data.episodes)}</strong><p>Öfkeli tıklama dizisi</p></div>
          <div><strong>{number(data.affected_sessions)}</strong><p>Etkilenen oturum</p></div>
        </div>}</LoadState>
      </Card>
      <Card title="Cihazlar" action={<ReportLink to="/devices" />}>
        <LoadState resource={devices} compact>{data => <DataTable rows={data} rowKey={row => row.device}
          columns={[{ key: 'device', label: 'Cihaz', render: deviceLabel },
            { key: 'sessions', label: 'Oturumlar', render: number, align: 'numeric' }]} />}</LoadState>
      </Card>
      <Card title="Trafik kaynakları" action={<ReportLink to="/acquisition" />}>
        <LoadState resource={acquisition} compact>{data => <DataTable rows={data}
          rowKey={row => JSON.stringify([row.source, row.medium, row.campaign])}
          columns={[{ key: 'source', label: 'Kaynak' }, { key: 'medium', label: 'Kanal' },
            { key: 'sessions', label: 'Oturumlar', render: number, align: 'numeric' }]} />}</LoadState>
      </Card>
    </div>
  </>
}

export function RealtimePage({ project, zone }) {
  return <RealtimeCard project={project} zone={zone} full />
}
