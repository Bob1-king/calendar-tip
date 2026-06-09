<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { Solar } from 'lunar-typescript'
import { WebviewWindow } from '@tauri-apps/api/webviewWindow'
import { emit, listen, type UnlistenFn } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { invoke } from '@tauri-apps/api/core'
import { useTipsStore } from '../stores/tips'
import { tipsOnDate, isCompleted, getDayLabel } from '../lib/calendar'
import { formatDate } from '../types/tip'
import type { Tip, Alarm } from '../types/tip'

const tipsStore = useTipsStore()
const now = ref(new Date())
const viewingDate = ref(formatDate(new Date()))
const boostFlashActive = ref(false)
let timer: ReturnType<typeof setInterval> | null = null
let alarmTimer: ReturnType<typeof setInterval> | null = null
let boostTimer: ReturnType<typeof setTimeout> | null = null
let unlistenDate: UnlistenFn | null = null

let alarmedDay = formatDate(new Date())
const alarmed = new Set<string>()
function loadAlarmedForToday() {
  const today = formatDate(new Date())
  alarmedDay = today
  alarmed.clear()
  try {
    const stored = localStorage.getItem(`alarmed-${today}`)
    if (stored) JSON.parse(stored).forEach((k: string) => alarmed.add(k))
  } catch {}
}
function markAlarmed(key: string) {
  alarmed.add(key)
  try { localStorage.setItem(`alarmed-${alarmedDay}`, JSON.stringify([...alarmed])) } catch {}
}

function boostFlash() {
  boostFlashActive.value = true
  if (boostTimer) clearTimeout(boostTimer)
  boostTimer = setTimeout(() => { boostFlashActive.value = false }, 30000)
}

async function fireAlarm(tip: Tip, alarm: Alarm) {
  if (alarm.style === 'fullscreen') {
    try {
      const existing = await WebviewWindow.getByLabel('alert')
      if (existing) await existing.close()
    } catch {}
    const w = new WebviewWindow('alert', {
      url: `index.html?alert=${tip.id}`,
      title: 'CalendarTip · 提醒',
      fullscreen: true,
      decorations: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
    })
    w.once('tauri://error', e => console.error('open alert failed:', e))
  } else {
    boostFlash()
    try {
      const me = getCurrentWindow()
      await me.show()
      await me.setFocus()
    } catch (e) { console.warn(e) }
  }
}

function checkAlarms() {
  const today = formatDate(new Date())
  if (today !== alarmedDay) loadAlarmedForToday()

  const todayList = tipsOnDate(tipsStore.tips, today)
  const d = new Date()
  const nowMin = d.getHours() * 60 + d.getMinutes()

  for (const tip of todayList) {
    if (!tip.time) continue
    if (isCompleted(tip, today)) continue
    const [h, m] = tip.time.split(':').map(Number)
    if (Number.isNaN(h) || Number.isNaN(m)) continue
    const tipMin = h * 60 + m
    tip.alarms.forEach((alarm, idx) => {
      const alarmMin = tipMin - (alarm.offsetMinutes || 0)
      const delta = nowMin - alarmMin
      if (delta >= 0 && delta < 5) {
        const key = `${tip.id}:${idx}`
        if (!alarmed.has(key)) {
          markAlarmed(key)
          fireAlarm(tip, alarm)
        }
      }
    })
  }
}

const todayStr = computed(() => formatDate(now.value))
const isToday = computed(() => viewingDate.value === todayStr.value)
const todayTips = computed(() => tipsOnDate(tipsStore.tips, todayStr.value))
const hasPendingToday = computed(() =>
  todayTips.value.some(t => !isCompleted(t, todayStr.value))
)

const info = computed(() => {
  const d = new Date(viewingDate.value + 'T00:00:00')
  const solar = Solar.fromDate(d)
  const lunar = solar.getLunar()
  return {
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
    weekday: '日一二三四五六'[d.getDay()],
    lunar: `${lunar.getMonthInChinese()}月${lunar.getDayInChinese()}`,
    ganzhi: `${lunar.getYearInGanZhi()}年 ${lunar.getMonthInGanZhi()}月 ${lunar.getDayInGanZhi()}日`,
  }
})

const dayTips = computed(() => tipsOnDate(tipsStore.tips, viewingDate.value))
const dayLabel = computed(() => getDayLabel(viewingDate.value))

async function applyOpacity(v: number) {
  document.documentElement.style.setProperty('--widget-opacity', String(v))
  // Tiered vibrancy: thick → thin → off as transparency increases
  let level = 2 // Sidebar (thick frosted) when fairly opaque
  if (v < 0.30) level = 0 // > 70% transparency → off, real see-through
  else if (v < 0.65) level = 1 // 35–70% transparency → Selection (thin)
  try { await invoke('set_vibrancy', { level }) } catch (e) { console.warn('set_vibrancy failed:', e) }
}

let unlistenOpacity: UnlistenFn | null = null

onMounted(async () => {
  timer = setInterval(() => { now.value = new Date() }, 30 * 1000)
  loadAlarmedForToday()
  alarmTimer = setInterval(checkAlarms, 30 * 1000)
  setTimeout(checkAlarms, 2000)

  const stored = localStorage.getItem('widget-opacity')
  await applyOpacity(stored ? parseFloat(stored) : 0.85)

  unlistenDate = await listen<string>('viewing-date-changed', (e) => {
    if (typeof e.payload === 'string') viewingDate.value = e.payload
  })
  unlistenOpacity = await listen<number>('widget-opacity-changed', (e) => {
    if (typeof e.payload === 'number') {
      applyOpacity(e.payload)
      try { localStorage.setItem('widget-opacity', String(e.payload)) } catch {}
    }
  })
})
onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
  if (alarmTimer) clearInterval(alarmTimer)
  if (boostTimer) clearTimeout(boostTimer)
  if (unlistenDate) unlistenDate()
  if (unlistenOpacity) unlistenOpacity()
})

function shiftDate(days: number) {
  const d = new Date(viewingDate.value + 'T00:00:00')
  d.setDate(d.getDate() + days)
  setDate(formatDate(d))
}
function goToday() { setDate(todayStr.value) }
async function setDate(date: string) {
  viewingDate.value = date
  await emit('viewing-date-changed', date)
}

async function openWindow(
  label: string,
  opts: { width: number; height: number; title: string; resizable?: boolean; url?: string }
) {
  try {
    const existing = await WebviewWindow.getByLabel(label)
    if (existing) {
      await existing.show()
      await existing.setFocus()
      return
    }
  } catch (e) {
    console.warn('getByLabel failed:', e)
  }
  const win = new WebviewWindow(label, {
    url: opts.url ?? 'index.html',
    title: opts.title,
    width: opts.width,
    height: opts.height,
    center: true,
    decorations: true,
    resizable: opts.resizable ?? false,
  })
  win.once('tauri://error', (e) => console.error(`failed to open ${label}:`, e))
}

async function openManager() {
  await openWindow('manager', { width: 720, height: 480, title: 'CalendarTip · 管理', resizable: true })
  try { await getCurrentWindow().hide() } catch (e) { console.error('hide widget failed:', e) }
}
function openAdd() {
  openWindow('add-tip', { width: 360, height: 520, title: '新建 tip' })
}
function openEdit(id: string) {
  openWindow('add-tip', { width: 360, height: 520, title: '编辑 tip', url: `index.html?edit=${id}` })
}

async function toggle(id: string) {
  await tipsStore.toggleComplete(id, viewingDate.value)
}
</script>

<template>
  <div class="widget" :class="{ pending: hasPendingToday, boost: boostFlashActive }" data-tauri-drag-region>
    <header class="header" data-tauri-drag-region>
      <div class="nav" data-tauri-drag-region>
        <button class="nav-btn" @click="shiftDate(-1)" title="前一天">‹</button>
        <button class="today-btn" @click="goToday" :disabled="isToday">
          {{ isToday ? '今天' : '回今天' }}
        </button>
        <button class="nav-btn" @click="shiftDate(1)" title="后一天">›</button>
      </div>
      <div class="date-line" data-tauri-drag-region>
        <span class="year" data-tauri-drag-region>{{ info.year }}</span>
        <span class="sep" data-tauri-drag-region>·</span>
        <span class="md" data-tauri-drag-region>{{ info.month }}</span>
        <span class="sep" data-tauri-drag-region>·</span>
        <span class="md" data-tauri-drag-region>{{ info.day }}</span>
      </div>
      <div class="meta-line" data-tauri-drag-region>
        <span class="weekday" data-tauri-drag-region>星期{{ info.weekday }}</span>
        <span class="lunar" data-tauri-drag-region>农历 {{ info.lunar }}</span>
      </div>
      <div class="ganzhi" data-tauri-drag-region>{{ info.ganzhi }}</div>
      <div v-if="dayLabel.text" class="festival" :class="dayLabel.kind || ''" data-tauri-drag-region>
        {{ dayLabel.text }}
      </div>
    </header>
    <div class="divider"></div>
    <main class="body">
      <div v-if="!dayTips.length" class="placeholder">
        {{ isToday ? '今天还没有 tip' : '这天没有 tip' }}
      </div>
      <ul v-else class="tip-list">
        <li
          v-for="t in dayTips"
          :key="t.id"
          class="tip"
          :class="{ done: isCompleted(t, viewingDate), allday: !t.time }"
        >
          <button class="check" @click.stop="toggle(t.id)" :title="isCompleted(t, viewingDate) ? '点击取消' : '点击标记完成'">
            {{ isCompleted(t, viewingDate) ? '☑' : '☐' }}
          </button>
          <div class="info" @click="openEdit(t.id)" :title="t.note || '点击编辑'">
            <div class="title-row">
              <span class="time">{{ t.time || '全天' }}</span>
              <span class="title">{{ t.title }}</span>
            </div>
            <div v-if="t.note" class="note">{{ t.note }}</div>
          </div>
        </li>
      </ul>
    </main>
    <footer class="footer">
      <button class="icon" title="管理 / 看月历" @click="openManager">⚙</button>
      <button class="icon" title="新建 tip" @click="openAdd">＋</button>
    </footer>
  </div>
</template>

<style scoped>
.widget {
  width: 100vw;
  height: 100vh;
  padding: 10px 12px 8px;
  display: flex;
  flex-direction: column;
  position: relative;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.45);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.18);
  overflow: hidden;
  background:
    radial-gradient(circle at 18% 12%,
      rgb(255 255 255 / calc(0.35 * var(--widget-opacity, 0.80))), transparent 55%),
    radial-gradient(circle at 85% 95%,
      rgb(198 169 140 / calc(0.22 * var(--widget-opacity, 0.80))), transparent 60%),
    linear-gradient(135deg,
      rgb(250 248 245 / var(--widget-opacity, 0.80)) 0%,
      rgb(243 237 226 / var(--widget-opacity, 0.80)) 100%);
}
.widget.pending::before {
  content: '';
  position: absolute;
  inset: 0;
  border: 3px solid transparent;
  pointer-events: none;
  border-radius: 14px;
  animation: edge-pulse 1.8s ease-in-out infinite;
  z-index: 10;
}
@keyframes edge-pulse {
  0%, 100% {
    border-color: rgba(216, 145, 122, 0.25);
    box-shadow: inset 0 0 0 0 rgba(216, 145, 122, 0);
  }
  50% {
    border-color: #D8917A;
    box-shadow: inset 0 0 22px rgba(216, 145, 122, 0.35);
  }
}
.widget.boost::before {
  animation: edge-pulse-strong 0.7s ease-in-out infinite;
}
@keyframes edge-pulse-strong {
  0%, 100% { border-color: rgba(216, 145, 122, 0.5); box-shadow: inset 0 0 8px rgba(216, 145, 122, 0.3); }
  50% { border-color: #D8917A; box-shadow: inset 0 0 36px rgba(216, 145, 122, 0.7); }
}

.header { cursor: move; }
.nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 2px;
}
.nav-btn, .today-btn {
  background: transparent;
  border: none;
  cursor: pointer;
  color: #8A857E;
  font-size: 14px;
  padding: 0 6px;
  border-radius: 3px;
  font-family: inherit;
}
.today-btn { font-size: 10px; padding: 2px 8px; }
.today-btn:disabled { color: #C6BFB5; cursor: default; }
.nav-btn:hover:not(:disabled), .today-btn:hover:not(:disabled) {
  background: rgba(198, 169, 140, 0.15);
  color: #C6A98C;
}

.date-line {
  display: flex;
  align-items: baseline;
  gap: 4px;
  color: #3D3A36;
  margin-bottom: 1px;
}
.year { font-size: 11px; color: #8A857E; }
.md { font-size: 16px; font-weight: 500; }
.sep { color: #C6A98C; font-size: 12px; margin: 0 2px; }
.weekday { font-size: 10px; color: #8A857E; margin-bottom: 3px; display: inline-block; margin-right: 6px; }
.lunar { font-size: 11px; color: #3D3A36; display: inline-block; }
.ganzhi { font-size: 10px; color: #A89F95; letter-spacing: 0.3px; margin-top: 1px; }
.festival {
  font-size: 11px;
  margin-top: 4px;
  font-weight: 600;
  display: inline-block;
  padding: 1px 8px;
  border-radius: 3px;
}
.festival.lunar-festival { color: #FFFFFF; background: #C53D32; }
.festival.solar-festival { color: #FFFFFF; background: #D49F26; }
.festival.jieqi { color: #FFFFFF; background: #4B9A6E; }

.meta-line { margin-bottom: 2px; }
.divider { height: 1px; background: #E8E4DE; margin: 4px 0; }

.body { flex: 1; overflow-y: auto; min-height: 0; }
.placeholder { font-size: 11px; color: #B6AFA5; text-align: center; margin-top: 16px; }

.tip-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 3px; }
.tip {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  font-size: 11px;
  padding: 4px 4px 4px 6px;
  border-radius: 4px;
  color: #3D3A36;
  border-left: 3px solid transparent;
}
.tip.allday {
  animation: flash-allday 1.8s ease-in-out infinite;
}
.tip.done {
  color: #B6AFA5;
}
.tip.done.allday {
  animation: none;
  background: rgba(198, 169, 140, 0.06);
  border-left-color: rgba(198, 169, 140, 0.3);
}
.tip.done .title { text-decoration: line-through; }
@keyframes flash-allday {
  0%, 100% {
    background: rgba(216, 145, 122, 0.10);
    box-shadow: inset 4px 0 0 rgba(216, 145, 122, 0.4);
  }
  50% {
    background: rgba(216, 145, 122, 0.55);
    box-shadow: inset 4px 0 0 #D8917A, 0 0 6px rgba(216, 145, 122, 0.4);
  }
}
.tip .check {
  background: transparent;
  border: none;
  cursor: pointer;
  font-size: 13px;
  padding: 0;
  color: #C6A98C;
  width: 16px;
  flex-shrink: 0;
  line-height: 1.4;
}
.tip .info { flex: 1; min-width: 0; cursor: pointer; padding-right: 2px; }
.tip .title-row { display: flex; gap: 4px; align-items: baseline; }
.tip .time { color: #8A857E; font-size: 10px; flex-shrink: 0; }
.tip .title { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tip .note {
  font-size: 10px;
  color: #8A857E;
  margin-top: 1px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.footer { display: flex; justify-content: flex-end; gap: 4px; margin-top: 2px; }
.icon {
  background: transparent;
  border: none;
  color: #8A857E;
  font-size: 13px;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 4px;
  transition: background 0.15s, color 0.15s;
}
.icon:hover {
  background: rgba(198, 169, 140, 0.18);
  color: #C6A98C;
}
</style>
