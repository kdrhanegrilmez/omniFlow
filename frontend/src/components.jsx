import { Activity, AlertCircle, ArrowRight, Inbox, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'

export function Logo() {
  return <span className="brand-icon" aria-hidden="true">
    <svg width="23" height="23" viewBox="0 0 24 24" fill="none">
      <ellipse cx="12" cy="12" rx="10" ry="5.4" transform="rotate(45 12 12)" stroke="currentColor" strokeWidth="1.65" />
      <ellipse cx="12" cy="12" rx="10" ry="5.4" transform="rotate(-45 12 12)" stroke="currentColor" strokeWidth="1.65" />
      <circle cx="12" cy="12" r="1.45" fill="currentColor" />
    </svg>
  </span>
}

export function Card({ title, action, className = '', children }) {
  return <section className={`card ${className}`}>
    {(title || action) && <div className="card-header"><h2>{title}</h2>{action}</div>}
    {children}
  </section>
}

export function ReportLink({ to, children = 'Raporu aç' }) {
  return <Link className="text-link" to={to}>{children}<ArrowRight size={14} /></Link>
}

export function Empty({ title = 'Bu aralıkta etkinlik yok', children, setup = false, compact = false }) {
  return <div className={`empty ${compact ? 'compact' : ''}`}>
    {!compact && <span className="empty-icon"><Inbox size={20} /></span>}
    <strong>{title}</strong>
    {children && <p>{children}</p>}
    {setup && <ReportLink to="/sdk">Takip kurulumu</ReportLink>}
  </div>
}

export function LoadState({ resource, children, compact = false }) {
  if (resource.pending) return <div role="status" aria-label="Rapor yükleniyor" className={`skeleton ${compact ? 'small' : ''}`} />
  if (resource.error) return <div role="alert" className="error-state">
    <AlertCircle size={18} /><span>{resource.error}</span>
    <button className="button secondary" onClick={resource.retry}><RefreshCw size={14} /> Tekrar dene</button>
  </div>
  return resource.data != null ? children(resource.data) : null
}

export function DataTable({ columns, rows, rowKey, empty = 'Eşleşen kayıt yok' }) {
  if (!rows.length) return <Empty title={empty} compact />
  return <div className="table-wrap"><table>
    <thead><tr>{columns.map(({ label, key, align }) => <th key={key} scope="col" className={align}>{label}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={rowKey ? rowKey(row) : index}>
      {columns.map(({ key, render, align }) => <td key={key} className={align}>{render ? render(row[key], row) : row[key]}</td>)}
    </tr>)}</tbody>
  </table></div>
}

export function LiveLabel() {
  return <span className="live-label"><Activity size={14} /> Son 30 dakika</span>
}
