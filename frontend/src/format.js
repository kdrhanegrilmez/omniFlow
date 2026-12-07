const numberFormat = new Intl.NumberFormat('tr-TR')
export const number = value => value == null ? '—' : numberFormat.format(value)
export const percent = value => value == null ? '—' : `${number(Math.round(value * 10) / 10)}%`
export const deviceLabel = value => ({
  desktop: 'Masaüstü', tablet: 'Tablet', mobile: 'Mobil', unknown: 'Bilinmiyor',
})[value] ?? value
export const duration = value => {
  if (value == null) return '—'
  const seconds = Math.round(value / 1000)
  const minutes = Math.floor(seconds / 60)
  return minutes ? `${minutes} dk ${seconds % 60} sn` : `${seconds} sn`
}
export const shortDate = value => new Intl.DateTimeFormat('tr-TR', {
  weekday: 'short', day: 'numeric', timeZone: 'UTC',
}).format(new Date(value))
export const time = (value, timeZone) => new Intl.DateTimeFormat('tr-TR', {
  hour: '2-digit', minute: '2-digit', timeZone,
}).format(new Date(value))
export const startOfDay = (date, zone) => `${date}T00:00:00${zone === 'UTC' ? 'Z' : '+03:00'}`

export function calendarDate(date, zone) {
  const parts = new Intl.DateTimeFormat('en', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: zone,
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

export function shiftDate(date, days) {
  const shifted = new Date(`${date}T00:00:00Z`)
  shifted.setUTCDate(shifted.getUTCDate() + days)
  return shifted.toISOString().slice(0, 10)
}
