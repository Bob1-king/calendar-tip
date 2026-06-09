export type RepeatKind = 'none' | 'weekly' | 'monthly' | 'yearly'
export type CalendarType = 'solar' | 'lunar'
export type AlarmStyle = 'flash' | 'fullscreen'

export type RepeatEnd =
  | { type: 'count'; value: number }
  | { type: 'until'; date: string }
  | { type: 'always' }

export interface Repeat {
  kind: RepeatKind
  interval?: number
  end: RepeatEnd
}

export interface Alarm {
  offsetMinutes: number
  style: AlarmStyle
}

export interface Tip {
  id: string
  title: string
  note?: string
  category?: string
  color?: string
  startDate: string
  time?: string
  calendarType: CalendarType
  repeat: Repeat
  alarms: Alarm[]
  completed: string[]
  skipped: string[]
  createdAt: string
  pausedUntil?: string
}

export function formatDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${dd}`
}

export function newTip(partial: Partial<Tip> = {}): Tip {
  return {
    id: crypto.randomUUID(),
    title: '',
    startDate: formatDate(new Date()),
    calendarType: 'solar',
    repeat: { kind: 'none', end: { type: 'always' } },
    alarms: [{ offsetMinutes: 0, style: 'flash' }],
    completed: [],
    skipped: [],
    createdAt: new Date().toISOString(),
    ...partial,
  }
}
