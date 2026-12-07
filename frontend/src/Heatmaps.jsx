import { useEffect, useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { heatmaps, useResource } from './api'
import { Card, DataTable, Empty, LoadState, ReportLink } from './components'
import { number } from './format'
import { usePagePreview } from './PagePreview'

const types = [['click', 'Tıklama'], ['mouse', 'Fare'], ['scroll', 'Kaydırma'], ['rage', 'Öfkeli tıklama']]
const typeNames = Object.fromEntries(types)
const fields = ['viewport_width', 'viewport_height', 'page_width', 'page_height']
const palette = [[37, 91, 227], [33, 187, 121], [250, 208, 60], [238, 64, 56]]
const layoutId = layout => fields.map(field => layout[field]).join('x')
const liveOptions = { polling: 3000, keepDataOnError: true }

const color = intensity => {
  const position = Math.min(intensity * (palette.length - 1), palette.length - 1)
  const low = Math.floor(position)
  const high = Math.min(low + 1, palette.length - 1)
  return palette[low].map((value, index) => value + (palette[high][index] - value) * (position - low))
}

function renderHeatmap(canvas, width, height, data, radius) {
  const scale = Math.min(window.devicePixelRatio || 1, 2, 2048 / Math.max(width, height))
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return
  if (data.curve) {
    for (const [index, { depth, percent }] of data.curve.slice(0, -1).entries()) {
      if (!percent) continue
      const next = data.curve[index + 1].depth
      context.fillStyle = `rgba(${color(percent / 100).map(Math.round).join(',')},${0.25 + percent / 160})`
      context.fillRect(0, depth * canvas.height / 100, canvas.width, (next - depth) * canvas.height / 100)
    }
    return
  }
  const max = Math.max(1, ...data.points.map(point => point.count))
  const size = Math.max(1, radius * scale)
  for (const { x, y, count } of data.points) {
    const cx = x * canvas.width
    const cy = y * canvas.height
    const gradient = context.createRadialGradient(cx, cy, 0, cx, cy, size)
    gradient.addColorStop(0, `rgba(0,0,0,${Math.sqrt(count / max) * 0.92})`)
    gradient.addColorStop(1, 'transparent')
    context.fillStyle = gradient
    context.fillRect(cx - size, cy - size, size * 2, size * 2)
  }
  const image = context.getImageData(0, 0, canvas.width, canvas.height)
  for (let index = 0; index < image.data.length; index += 4) {
    const alpha = image.data[index + 3]
    if (alpha === 0) continue
    const [red, green, blue] = color(alpha / 235)
    image.data[index] = red
    image.data[index + 1] = green
    image.data[index + 2] = blue
  }
  context.putImageData(image, 0, 0)
}

function HeatmapCanvas({ data, layout, kind, project, path, refreshError }) {
  const [opacity, setOpacity] = useState(75)
  const [radius, setRadius] = useState(26)
  const [file, setFile] = useState(null)
  const [snapshot, setSnapshot] = useState('')
  const [error, setError] = useState('')
  const [mismatch, setMismatch] = useState(false)
  const pagePreview = usePagePreview(project.id, path, layout.viewport_width, layout.viewport_height)
  const canvas = useRef(null)
  const stage = useRef(null)
  const showHome = pagePreview.fallback && !snapshot
  useEffect(() => {
    const target = stage.current
    if (!target) return undefined
    const draw = () => {
      const { width, height } = target.getBoundingClientRect()
      if (canvas.current && width && height) renderHeatmap(canvas.current, width, height, data, radius)
    }
    const observer = new ResizeObserver(draw)
    observer.observe(target)
    draw()
    return () => observer.disconnect()
  }, [data, radius, showHome])

  const pageWidth = layout.page_width
  const pageHeight = layout.page_height
  useEffect(() => {
    if (!file) return undefined
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      const scale = image.naturalWidth / pageWidth
      if (scale < 1 || Math.abs(image.naturalHeight - pageHeight * scale) > 2) {
        setError(`${pageWidth} × ${pageHeight} CSS piksel boyutuyla uyumlu bir tam sayfa görüntüsü seçin.`)
      } else setSnapshot(url)
    }
    image.onerror = () => setError('Görüntü açılamadı.')
    image.src = url
    return () => {
      image.onload = null
      image.onerror = null
      URL.revokeObjectURL(url)
    }
  }, [file, pageWidth, pageHeight])

  const pick = event => {
    const image = event.target.files[0]
    setSnapshot('')
    setError('')
    setFile(null)
    event.target.value = ''
    if (!image) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(image.type) || image.size > 8 * 1024 * 1024) {
      setError('En fazla 8 MiB boyutunda PNG, JPEG veya WebP seçin.')
      return
    }
    setFile(image)
  }

  return <>
    <div className="heatmap-summary" aria-label="Isı haritası ölçümleri">
      <span data-testid="heatmap-events"><strong>{number(data.samples.events)}</strong> olay</span>
      <span><strong>{number(data.samples.page_views)}</strong> ölçülen görüntüleme</span>
      <span className="muted">{snapshot ? file.name : showHome ? 'Site ana sayfası' : pagePreview.source ? 'Site görüntüsü' : pagePreview.loading ? 'Site görüntüsü hazırlanıyor…' : 'Arka plan ızgarası'}</span>
      {refreshError && <span className="negative">Bağlantı bekleniyor</span>}
    </div>
    <div className="heatmap-controls">
      <label>Katman yoğunluğu<input type="range" min="10" max="100" value={opacity} onChange={event => setOpacity(Number(event.target.value))} /></label>
      {kind !== 'scroll' && <label>Yarıçap<input type="range" min="8" max="65" value={radius} onChange={event => setRadius(Number(event.target.value))} /></label>}
      <label className="button secondary file-action"><ImagePlus size={16} /> Ekran görüntüsü seç
        <input className="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} />
      </label>
      {snapshot && <button className="button secondary" onClick={() => { setFile(null); setSnapshot('') }}>Ekran görüntüsünü kaldır</button>}
    </div>
    {(error || (!snapshot && (pagePreview.error || mismatch || showHome))) && <p className="report-note">
      {error || pagePreview.error || (showHome ? 'Bu yol açılmadığı için site ana sayfası gösteriliyor. Kaydedilen konumları alttaki tabloda görebilirsiniz.' :
        'Sayfanın boyutu kaydedildiğinden beri değişmiş. Isı katmanının hizası yaklaşık.')}
    </p>}
    <div className="heatmap-scroll">
      {showHome ? <img className="heatmap-empty-preview" src={pagePreview.source} alt="Web sitesi ana sayfası" /> :
      <div className="heatmap-stage" ref={stage} style={{ '--page-ratio': `${pageWidth} / ${pageHeight}`, '--page-width': `${pageWidth}px` }}>
        {snapshot ? <img src={snapshot} alt="Seçilen tam sayfa ekran görüntüsü" /> :
          pagePreview.source && <img src={pagePreview.source} alt="Web sitesi önizlemesi" onLoad={event => {
            const { naturalWidth, naturalHeight } = event.currentTarget
            setMismatch(Math.abs(naturalWidth - pageWidth) > 4 || Math.abs(naturalHeight - pageHeight) > pageHeight * 0.04)
          }} />}
        <canvas ref={canvas} style={{ opacity: opacity / 100 }} aria-label={`${typeNames[kind]} ısı haritası`} role="img" />
      </div>}
    </div>
    <div className="heatmap-legend"><span>Düşük</span><i /><span>Yüksek</span></div>
    {data.curve ? <DataTable rows={data.curve} rowKey={row => row.depth} columns={[
      { key: 'depth', label: 'Sayfa derinliği', render: value => `${value}%` },
      { key: 'count', label: 'Bu derinliğe ulaşan görüntüleme', render: number, align: 'numeric' },
      { key: 'percent', label: 'Ölçülen görüntülemelerdeki pay', render: value => `${number(value)}%`, align: 'numeric' },
    ]} /> : <DataTable rows={data.points.slice(0, 10)} columns={[
      { key: 'x', label: 'Yatay konum', render: value => `${number(Math.round(value * 100))}%` },
      { key: 'y', label: 'Dikey konum', render: value => `${number(Math.round(value * 100))}%` },
      { key: 'count', label: 'Olaylar', render: number, align: 'numeric' },
    ]} />}
  </>
}

function WaitingForSamples({ project, refreshError }) {
  const preview = usePagePreview(project.id, '/')
  return <>
    <Empty title="İlk etkileşim bekleniyor" setup>
      <a className="text-link" href={project.website_url} target="_blank" rel="noreferrer">Siteyi açıp</a> etkileşim oluşturun.
      Kayıtlar geldikçe harita burada güncellenir.
    </Empty>
    {(preview.loading || preview.error || refreshError) && <p className="report-note" role="status">
      {refreshError ? 'Bağlantı bekleniyor.' : preview.loading ? 'Site görüntüsü hazırlanıyor…' : preview.error}
    </p>}
    {preview.source && <div className="heatmap-scroll"><img className="heatmap-empty-preview" src={preview.source} alt="Web sitesi önizlemesi" /></div>}
  </>
}

function LayoutData({ project, filters, kind, layouts, refreshError }) {
  const [path, setPath] = useState('')
  const [selected, setSelected] = useState('')
  const paths = [...new Set(layouts.map(item => item.path))]
  const activePath = paths.includes(path) ? path : paths[0]
  const choices = layouts.filter(item => item.path === activePath)
  const layout = choices.find(item => layoutId(item) === selected) || choices[0]
  const resource = useResource(layout ? heatmaps(project, 'data', {
    ...filters, kind, page_path: activePath, ...Object.fromEntries(fields.map(key => [key, layout[key]])),
  }) : null, liveOptions)
  if (!layout) return <WaitingForSamples project={project} refreshError={refreshError} />
  return <>
    <div className="heatmap-selects">
      <label>Sayfa<select aria-label="Sayfa" value={activePath} onChange={event => setPath(event.target.value)}>
        {paths.map(item => <option key={item}>{item}</option>)}
      </select></label>
      <label>Sayfa düzeni<select aria-label="Sayfa düzeni" value={layoutId(layout)} onChange={event => setSelected(event.target.value)}>
        {choices.map(item => <option key={layoutId(item)} value={layoutId(item)}>
          {item.viewport_width} × {item.viewport_height} tarayıcı · {item.page_width} × {item.page_height} sayfa
        </option>)}
      </select></label>
    </div>
    <LoadState resource={resource}>{data => data.samples.events ?
      <HeatmapCanvas key={`${activePath}:${layoutId(layout)}`} data={data} layout={layout} kind={kind}
        project={project} path={activePath} refreshError={refreshError || resource.refreshError} /> :
      <Empty title="Eşleşen ölçüm yok" />}</LoadState>
  </>
}

export function Heatmaps({ project, filters }) {
  const [kind, setKind] = useState('click')
  const resource = useResource(heatmaps(project, 'pages', { ...filters, kind }), liveOptions)
  return <Card title="Sayfa ısı haritası" action={
    <div className="monitor-actions">
      <ReportLink to="/monitoring">Ziyaretçileri izle</ReportLink>
      <span className="heatmap-live"><i aria-hidden="true" /> Canlı · 3 sn</span>
    </div>
  }>
    <div className="report-controls"><div className="tabs" aria-label="Isı haritası türü">
      {types.map(([key, label]) => <button key={key} type="button" aria-pressed={kind === key}
        onClick={() => setKind(key)}>{label}</button>)}
    </div></div>
    <p className="report-note">{{
      click: 'Tıklamalar, seçilen düzendeki sayfa konumlarına göre gruplanır.',
      mouse: 'Örneklenen fare hareketleri işaretçi yoğunluğunu gösterir.',
      scroll: 'Her derinliğe ulaşan ölçülmüş sayfa görüntülemelerinin payı.',
      rage: 'Her nokta, aynı bölgede art arda yapılan hızlı tıklamalardan oluşan bir diziyi temsil eder.',
    }[kind]}</p>
    <LoadState resource={resource}>{data => <LayoutData project={project} filters={filters} kind={kind}
      layouts={data} refreshError={resource.refreshError} />}</LoadState>
  </Card>
}
