import { Solar } from 'lunar-typescript'
import type { Tip } from '../types/tip'
import { formatDate } from '../types/tip'

export function getDayLabel(date: string): { text: string; kind: 'lunar-festival' | 'solar-festival' | 'jieqi' | null } {
  try {
    const d = new Date(date + 'T00:00:00')
    const solar = Solar.fromDate(d)
    const lunar = solar.getLunar()

    const lunarFest = (lunar as any).getFestivals?.() ?? []
    if (lunarFest.length) return { text: lunarFest[0], kind: 'lunar-festival' }

    const lunarOther = (lunar as any).getOtherFestivals?.() ?? []
    if (lunarOther.length) return { text: lunarOther[0], kind: 'lunar-festival' }

    const solarFest = (solar as any).getFestivals?.() ?? []
    if (solarFest.length) return { text: solarFest[0], kind: 'solar-festival' }

    const solarOther = (solar as any).getOtherFestivals?.() ?? []
    if (solarOther.length) return { text: solarOther[0], kind: 'solar-festival' }

    const jq = (lunar as any).getJieQi?.() ?? ''
    if (jq) return { text: jq, kind: 'jieqi' }
  } catch {}
  return { text: '', kind: null }
}

export function tipsOnDate(tips: Tip[], date: string): Tip[] {
  return tips
    .filter(t => occursOn(t, date))
    .sort((a, b) => (a.time || '00:00').localeCompare(b.time || '00:00'))
}

export function isCompleted(tip: Tip, date: string): boolean {
  return tip.completed.includes(date)
}

export function occursOn(tip: Tip, date: string): boolean {
  if (tip.skipped.includes(date)) return false
  if (tip.pausedUntil && date <= tip.pausedUntil) return false
  if (tip.startDate > date) return false

  if (tip.repeat.kind === 'none') {
    return tip.startDate === date
  }

  const start = new Date(tip.startDate + 'T00:00:00')
  const target = new Date(date + 'T00:00:00')
  const interval = tip.repeat.interval || 1

  let occurrenceIndex = -1

  if (tip.calendarType === 'lunar' && (tip.repeat.kind === 'yearly' || tip.repeat.kind === 'monthly')) {
    try {
      const startLunar = Solar.fromDate(start).getLunar()
      const targetLunar = Solar.fromDate(target).getLunar()
      const sMonth = Math.abs(startLunar.getMonth())
      const tMonth = Math.abs(targetLunar.getMonth())
      if (tip.repeat.kind === 'yearly') {
        if (sMonth !== tMonth || startLunar.getDay() !== targetLunar.getDay()) return false
        const yearDiff = targetLunar.getYear() - startLunar.getYear()
        if (yearDiff < 0 || yearDiff % interval !== 0) return false
        occurrenceIndex = yearDiff / interval
      } else {
        if (startLunar.getDay() !== targetLunar.getDay()) return false
        const monthDiff = (targetLunar.getYear() - startLunar.getYear()) * 12 + (tMonth - sMonth)
        if (monthDiff < 0 || monthDiff % interval !== 0) return false
        occurrenceIndex = monthDiff / interval
      }
    } catch (e) {
      return false
    }
  } else if (tip.repeat.kind === 'weekly') {
    if (start.getDay() !== target.getDay()) return false
    const diffDays = Math.round((target.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))
    if (diffDays < 0 || diffDays % 7 !== 0) return false
    const weeks = diffDays / 7
    if (weeks % interval !== 0) return false
    occurrenceIndex = weeks / interval
  } else if (tip.repeat.kind === 'monthly') {
    if (start.getDate() !== target.getDate()) return false
    const monthDiff =
      (target.getFullYear() - start.getFullYear()) * 12 +
      (target.getMonth() - start.getMonth())
    if (monthDiff < 0 || monthDiff % interval !== 0) return false
    occurrenceIndex = monthDiff / interval
  } else if (tip.repeat.kind === 'yearly') {
    if (start.getMonth() !== target.getMonth() || start.getDate() !== target.getDate())
      return false
    const yearDiff = target.getFullYear() - start.getFullYear()
    if (yearDiff < 0 || yearDiff % interval !== 0) return false
    occurrenceIndex = yearDiff / interval
  }

  if (occurrenceIndex < 0) return false

  const end = tip.repeat.end
  if (end.type === 'always') return true
  if (end.type === 'until') return date <= end.date
  if (end.type === 'count') return occurrenceIndex < end.value
  return false
}

export interface GridDay {
  date: string
  inMonth: boolean
}

export function getMonthGrid(year: number, month: number): GridDay[] {
  const first = new Date(year, month - 1, 1)
  const firstDayOfWeek = first.getDay()
  const offset = (firstDayOfWeek + 6) % 7
  const days: GridDay[] = []
  for (let i = 0; i < 42; i++) {
    const d = new Date(year, month - 1, 1 - offset + i)
    days.push({
      date: formatDate(d),
      inMonth: d.getMonth() === month - 1,
    })
  }
  return days
}
