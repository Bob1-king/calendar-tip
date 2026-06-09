<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { Solar } from 'lunar-typescript'
import { WebviewWindow } from '@tauri-apps/api/webviewWindow'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { emit, listen, type UnlistenFn } from '@tauri-apps/api/event'
import { useTipsStore } from '../stores/tips'
import { tipsOnDate, isCompleted, getMonthGrid, getDayLabel, occursOn } from '../lib/calendar'
import { formatDate } from '../types/tip'
import type { Tip } from '../types/tip'

const tipsStore = useTipsStore()
const todayStr = formatDate(new Date())
const now = new Date()
const year = ref(now.getFullYear())
const month = ref(now.getMonth() + 1)
const selectedDate = ref(todayStr)
const widgetOpacity = ref(0.90)
const searchQuery = ref('')

function nextOccurrence(tip: Tip): string {
  if (tip.repeat.kind === 'none') return tip.startDate
  const today = new Date()
  for (let i = 0; i < 730; i++) {
    const d = new Date(today)
    d.setDate(today.getDate() + i)
    const dateStr = formatDate(d)
    if (occursOn(tip, dateStr)) return dateStr
  }
  return tip.startDate
}

const searchResults = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return []
  return tipsStore.tips
    .filter(t =>
      t.title.toLowerCase().includes(q) ||
      (t.note ?? '').toLowerCase().includes(q)
    )
    .map(t => ({ tip: t, nextDate: nextOccurrence(t) }))
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate))
})

function repeatLabel(kind: string) {
  return kind === 'weekly' ? '每周' : kind === 'monthly' ? '每月' : kind === 'yearly' ? '每年' : ''
}

async function jumpToResult(date: string) {
  await selectDate(date)
  snapToDate(date)
  searchQuery.value = ''
}
let unlistenDate: UnlistenFn | null = null
let suppressEmit = false

const monthGrid = computed(() => getMonthGrid(year.value, month.value))
const tipsOfSelected = computed(() =>
  tipsOnDate(tipsStore.tips, selectedDate.value)
)

function tipCount(date: string) {
  return tipsOnDate(tipsStore.tips, date).length
}
function dayNum(date: string) {
  return Number(date.split('-')[2])
}
function lunarShort(date: string) {
  const d = new Date(date + 'T00:00:00')
  const lunar = Solar.fromDate(d).getLunar()
  const day = lunar.getDayInChinese()
  if (day === '初一') return `${lunar.getMonthInChinese()}月`
  return day
}

function cellLabel(date: string): { text: string; kind: string } {
  const dl = getDayLabel(date)
  if (dl.text) return { text: dl.text, kind: dl.kind || 'lunar' }
  return { text: lunarShort(date), kind: 'lunar' }
}

const todayLabel = computed(() => getDayLabel(selectedDate.value))

function prevMonth() {
  if (month.value === 1) { year.value--; month.value = 12 }
  else month.value--
}
function nextMonth() {
  if (month.value === 12) { year.value++; month.value = 1 }
  else month.value++
}
function goToday() {
  year.value = now.getFullYear()
  month.value = now.getMonth() + 1
  selectDate(todayStr)
}

async function selectDate(date: string) {
  selectedDate.value = date
  if (!suppressEmit) await emit('viewing-date-changed', date)
}

function snapToDate(date: string) {
  const d = new Date(date + 'T00:00:00')
  year.value = d.getFullYear()
  month.value = d.getMonth() + 1
}

let unlistenClose: UnlistenFn | null = null

async function showWidget() {
  try {
    const widget = await WebviewWindow.getByLabel('widget')
    if (widget) {
      await widget.show()
      await widget.setFocus()
    }
  } catch (e) { console.error('show widget failed:', e) }
}

async function backToWidget() {
  await showWidget()
  try { await getCurrentWindow().close() } catch (e) { console.error(e) }
}

const transparencyPct = computed({
  get: () => Math.round((1 - widgetOpacity.value) * 100),
  set: (v: number) => { widgetOpacity.value = (100 - v) / 100 },
})

async function onTransparencyChange() {
  try { localStorage.setItem('widget-opacity', String(widgetOpacity.value)) } catch {}
  await emit('widget-opacity-changed', widgetOpacity.value)
}

onMounted(async () => {
  const stored = localStorage.getItem('widget-opacity')
  if (stored) widgetOpacity.value = parseFloat(stored)
  unlistenDate = await listen<string>('viewing-date-changed', (e) => {
    if (typeof e.payload === 'string' && e.payload !== selectedDate.value) {
      suppressEmit = true
      selectedDate.value = e.payload
      snapToDate(e.payload)
      setTimeout(() => { suppressEmit = false }, 50)
    }
  })
  unlistenClose = await getCurrentWindow().onCloseRequested(async () => {
    await showWidget()
  })
})
onBeforeUnmount(() => {
  if (unlistenDate) unlistenDate()
  if (unlistenClose) unlistenClose()
})

watch(selectedDate, (v) => snapToDate(v))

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

function openAdd() {
  openWindow('add-tip', { width: 360, height: 520, title: '新建 tip' })
}
function openEdit(id: string) {
  openWindow('add-tip', { width: 360, height: 520, title: '编辑 tip', url: `index.html?edit=${id}` })
}

async function toggle(id: string) {
  await tipsStore.toggleComplete(id, selectedDate.value)
}
</script>

<template>
  <div class="manager">
    <header class="header">
      <button class="nav" @click="prevMonth">←</button>
      <h2>{{ year }} 年 {{ month }} 月</h2>
      <button class="nav" @click="nextMonth">→</button>
      <button class="today-btn" @click="goToday">今天</button>
      <input
        v-model="searchQuery"
        type="text"
        class="search"
        placeholder="🔍 搜索 tip 关键词…"
      />
      <button v-if="searchQuery" class="clear-search" @click="searchQuery = ''" title="清除">×</button>
      <button class="back-btn" @click="backToWidget" title="关闭月历，回到挂件">回挂件</button>
    </header>

    <div class="layout">
      <section class="calendar">
        <div class="week-row">
          <span v-for="w in ['一','二','三','四','五','六','日']" :key="w">{{ w }}</span>
        </div>
        <div class="grid">
          <button
            v-for="day in monthGrid"
            :key="day.date"
            class="cell"
            :class="{
              outside: !day.inMonth,
              today: day.date === todayStr,
              selected: day.date === selectedDate,
            }"
            @click="selectDate(day.date)"
          >
            <div class="solar">{{ dayNum(day.date) }}</div>
            <div class="sub" :class="cellLabel(day.date).kind">{{ cellLabel(day.date).text }}</div>
            <div v-if="tipCount(day.date) > 0" class="dot">●</div>
          </button>
        </div>
      </section>

      <aside class="sidebar">
        <h3 v-if="!searchQuery">
          {{ selectedDate }}{{ selectedDate === todayStr ? ' · 今天' : '' }}
          <span v-if="todayLabel.text" class="fest-tag" :class="todayLabel.kind || ''">{{ todayLabel.text }}</span>
        </h3>
        <h3 v-else>
          搜索结果（{{ searchResults.length }}）
        </h3>

        <ul v-if="searchQuery" class="tip-list">
          <li v-for="r in searchResults" :key="r.tip.id" class="tip search-result" @click="jumpToResult(r.nextDate)">
            <div class="meta">
              <div class="title">{{ r.tip.title }}</div>
              <div class="sub">
                {{ r.nextDate }}
                <span v-if="r.tip.time"> · {{ r.tip.time }}</span>
                <span v-if="r.tip.repeat.kind !== 'none'" class="repeat">
                  · {{ repeatLabel(r.tip.repeat.kind) }}{{ r.tip.calendarType === 'lunar' ? '（农历）' : '' }}
                </span>
              </div>
              <div v-if="r.tip.note" class="note">{{ r.tip.note }}</div>
            </div>
          </li>
          <li v-if="!searchResults.length" class="empty">没找到匹配的 tip</li>
        </ul>

        <ul v-else class="tip-list">
          <li v-for="t in tipsOfSelected" :key="t.id" class="tip" :class="{ allday: !t.time }">
            <button class="check" @click.stop="toggle(t.id)">
              {{ isCompleted(t, selectedDate) ? '☑' : '☐' }}
            </button>
            <div class="meta" @click="openEdit(t.id)" :title="t.note || '点击编辑'">
              <div class="title" :class="{ done: isCompleted(t, selectedDate) }">{{ t.title }}</div>
              <div class="sub">
                {{ t.time || '全天' }}
                <span v-if="t.repeat.kind !== 'none'" class="repeat">
                  · 循环（{{ repeatLabel(t.repeat.kind) }}{{ t.calendarType === 'lunar' ? '·农历' : '' }}）
                </span>
              </div>
              <div v-if="t.note" class="note">{{ t.note }}</div>
            </div>
          </li>
          <li v-if="!tipsOfSelected.length" class="empty">这一天还没有 tip</li>
        </ul>
        <button v-if="!searchQuery" class="add" @click="openAdd">＋ 新建 tip</button>

        <div class="settings">
          <div class="settings-title">外观</div>
          <div class="opacity-row">
            <span>挂件透明度</span>
            <input
              type="range"
              min="0"
              max="100"
              step="2"
              v-model.number="transparencyPct"
              @input="onTransparencyChange"
            />
            <span class="value">{{ transparencyPct }}%</span>
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.manager {
  width: 100vw;
  height: 100vh;
  background:
    radial-gradient(circle at 0% 0%, rgba(198, 169, 140, 0.10), transparent 45%),
    radial-gradient(circle at 100% 100%, rgba(168, 195, 176, 0.10), transparent 50%),
    linear-gradient(160deg, #FBF8F2 0%, #F2ECE0 100%);
  display: flex;
  flex-direction: column;
  padding: 12px 16px 16px;
}
.header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid #E8E4DE;
}
.header h2 {
  margin: 0;
  font-size: 14px;
  color: #3D3A36;
  font-weight: 500;
  min-width: 100px;
  text-align: center;
}
.nav, .today-btn {
  background: transparent;
  border: 1px solid #E8E4DE;
  border-radius: 4px;
  cursor: pointer;
  padding: 3px 10px;
  font-size: 12px;
  color: #3D3A36;
  font-family: inherit;
}
.nav:hover, .today-btn:hover, .back-btn:hover { background: #F2EFEB; }
.today-btn { margin-left: auto; }
.back-btn {
  background: #C6A98C;
  color: white;
  border: 1px solid #C6A98C;
  border-radius: 4px;
  cursor: pointer;
  padding: 3px 10px;
  font-size: 12px;
  font-family: inherit;
}
.back-btn:hover { background: #B8997C; border-color: #B8997C; }

.search {
  flex: 0 1 200px;
  padding: 4px 10px;
  border: 1px solid #E8E4DE;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.7);
  font-size: 12px;
  color: #3D3A36;
  font-family: inherit;
  outline: none;
}
.search:focus { border-color: #C6A98C; background: white; }
.clear-search {
  background: transparent;
  border: none;
  color: #8A857E;
  font-size: 16px;
  cursor: pointer;
  padding: 0 4px;
  margin-left: -28px;
  z-index: 1;
}
.clear-search:hover { color: #D8917A; }

.search-result {
  cursor: pointer;
  border-radius: 4px;
}
.search-result:hover { background: rgba(198, 169, 140, 0.12); }

.layout {
  flex: 1;
  display: grid;
  grid-template-columns: 1fr 240px;
  gap: 16px;
  margin-top: 12px;
  min-height: 0;
}

.calendar { display: flex; flex-direction: column; min-height: 0; }
.week-row {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  text-align: center;
  font-size: 11px;
  color: #8A857E;
  padding-bottom: 4px;
}
.grid {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  grid-template-rows: repeat(6, 1fr);
  gap: 2px;
}
.cell {
  background: transparent;
  border: 1px solid transparent;
  border-radius: 4px;
  cursor: pointer;
  padding: 4px 2px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  font-family: inherit;
  color: #3D3A36;
  position: relative;
  min-height: 0;
}
.cell:hover { background: #F2EFEB; }
.cell.outside { color: #C6BFB5; }
.cell.today .solar { color: #C6A98C; font-weight: 600; }
.cell.selected { border-color: #C6A98C; background: rgba(198, 169, 140, 0.1); }
.cell .solar { font-size: 14px; line-height: 1.1; }
.cell .sub { font-size: 9px; line-height: 1.1; margin-top: 2px; color: #A89F95; }
.cell .sub.lunar-festival {
  color: #FFFFFF;
  background: #C53D32;
  font-weight: 600;
  padding: 1px 4px;
  border-radius: 2px;
}
.cell .sub.solar-festival {
  color: #FFFFFF;
  background: #D49F26;
  font-weight: 600;
  padding: 1px 4px;
  border-radius: 2px;
}
.cell .sub.jieqi {
  color: #FFFFFF;
  background: #4B9A6E;
  font-weight: 600;
  padding: 1px 4px;
  border-radius: 2px;
}
.cell .dot { color: #C6A98C; font-size: 9px; margin-top: auto; }

.sidebar {
  background: rgba(255, 255, 255, 0.72);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(232, 228, 222, 0.7);
  border-radius: 8px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  min-height: 0;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}
.sidebar h3 {
  margin: 0 0 8px;
  font-size: 13px;
  color: #3D3A36;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.fest-tag {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 3px;
  font-weight: 500;
}
.fest-tag.lunar-festival { background: #C53D32; color: white; }
.fest-tag.solar-festival { background: #D49F26; color: white; }
.fest-tag.jieqi { background: #4B9A6E; color: white; }
.tip-list { list-style: none; margin: 0; padding: 0; flex: 1; overflow-y: auto; }
.tip {
  display: flex;
  gap: 6px;
  padding: 6px 4px 6px 6px;
  border-bottom: 1px solid #F2EFEB;
  align-items: flex-start;
  border-left: 3px solid transparent;
}
.tip.allday {
  background: rgba(198, 169, 140, 0.14);
  border-left-color: #C6A98C;
}
.tip .check {
  background: transparent; border: none; cursor: pointer; padding: 0;
  font-size: 14px; color: #C6A98C; flex-shrink: 0; line-height: 1.2;
}
.tip .meta { flex: 1; min-width: 0; cursor: pointer; }
.tip .title { font-size: 12px; color: #3D3A36; }
.tip .title.done { color: #B6AFA5; text-decoration: line-through; }
.tip .sub { font-size: 10px; color: #8A857E; margin-top: 2px; }
.tip .note { font-size: 11px; color: #6E6962; margin-top: 4px; white-space: pre-wrap; }
.empty { color: #B6AFA5; font-size: 11px; padding: 8px 0; }
.add {
  margin-top: 8px;
  padding: 6px;
  background: #C6A98C;
  color: white;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font-size: 12px;
  font-family: inherit;
}
.add:hover { background: #B8997C; }

.settings {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid #E8E4DE;
}
.settings-title {
  font-size: 11px;
  color: #8A857E;
  margin-bottom: 6px;
  letter-spacing: 0.5px;
}
.opacity-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: #3D3A36;
}
.opacity-row > span { flex-shrink: 0; }
.opacity-row .value { color: #C6A98C; font-weight: 500; min-width: 32px; text-align: right; }
.opacity-row input[type="range"] {
  flex: 1;
  accent-color: #C6A98C;
  cursor: pointer;
}
</style>
