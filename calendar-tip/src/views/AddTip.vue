<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { WebviewWindow } from '@tauri-apps/api/webviewWindow'
import { useTipsStore } from '../stores/tips'
import { newTip, formatDate } from '../types/tip'

const tipsStore = useTipsStore()
const win = getCurrentWindow()

const editId = new URLSearchParams(window.location.search).get('edit')
const isEdit = computed(() => !!editId)

const form = ref({
  title: '',
  note: '',
  startDate: formatDate(new Date()),
  time: '',
  calendarType: 'solar' as 'solar' | 'lunar',
  repeatKind: 'none' as 'none' | 'weekly' | 'monthly' | 'yearly',
  endType: 'always' as 'count' | 'until' | 'always',
  endCount: 5,
  endDate: '',
  alarmStyle: 'flash' as 'flash' | 'fullscreen',
})

onMounted(async () => {
  if (!tipsStore.loaded) await tipsStore.load()
  if (editId) {
    const t = tipsStore.tips.find(x => x.id === editId)
    if (t) {
      const endType = t.repeat.end.type
      form.value = {
        title: t.title,
        note: t.note ?? '',
        startDate: t.startDate,
        time: t.time ?? '',
        calendarType: t.calendarType,
        repeatKind: t.repeat.kind,
        endType,
        endCount: endType === 'count' ? t.repeat.end.value : 5,
        endDate: endType === 'until' ? t.repeat.end.date : '',
        alarmStyle: t.alarms[0]?.style ?? 'flash',
      }
    }
  }
})

const canSave = computed(() => form.value.title.trim().length > 0)

async function save() {
  if (!canSave.value) return
  const f = form.value
  const repeatEnd =
    f.repeatKind === 'none'
      ? ({ type: 'always' } as const)
      : f.endType === 'count'
        ? ({ type: 'count', value: f.endCount } as const)
        : f.endType === 'until'
          ? ({ type: 'until', date: f.endDate } as const)
          : ({ type: 'always' } as const)
  const payload = {
    title: f.title.trim(),
    note: f.note.trim() || undefined,
    startDate: f.startDate,
    time: f.time || undefined,
    calendarType: f.calendarType,
    repeat: { kind: f.repeatKind, end: repeatEnd },
    alarms: [{ offsetMinutes: 0, style: f.alarmStyle }],
  }
  if (editId) {
    await tipsStore.update(editId, payload)
  } else {
    await tipsStore.add(newTip(payload))
  }
  await closeWindow()
}

async function cancel() {
  await closeWindow()
}

async function closeWindow() {
  try {
    await win.close()
  } catch (e) {
    console.error('close failed:', e)
    try { await win.destroy() } catch {}
  }
}

async function deleteTip() {
  if (!editId) return
  await tipsStore.remove(editId)
  await closeWindow()
}

async function previewAlert() {
  const f = form.value
  const params = new URLSearchParams({
    preview: '1',
    title: f.title.trim() || '示例标题',
    note: f.note.trim(),
    time: f.time || '',
  })
  try {
    const existing = await WebviewWindow.getByLabel('alert')
    if (existing) await existing.close()
  } catch {}
  const win2 = new WebviewWindow('alert', {
    url: `index.html?${params.toString()}`,
    title: 'CalendarTip · 提醒',
    fullscreen: true,
    decorations: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
  })
  win2.once('tauri://error', (e) => console.error('open alert failed:', e))
}
</script>

<template>
  <div class="add-tip">
    <h2>{{ isEdit ? '编辑 tip' : '新建 tip' }}</h2>

    <label>
      <span>标题</span>
      <input v-model="form.title" placeholder="例如：晨会、给妈打电话、CFA考试" autofocus />
    </label>

    <label class="note-row">
      <span>备注</span>
      <textarea v-model="form.note" rows="3" placeholder="可写正文细节，留空即可" />
    </label>

    <label>
      <span>日期</span>
      <input v-model="form.startDate" type="date" />
    </label>

    <label v-if="form.repeatKind !== 'none'">
      <span>按</span>
      <select v-model="form.calendarType">
        <option value="solar">公历循环</option>
        <option value="lunar">农历循环（生日 / 传统节日）</option>
      </select>
    </label>

    <label>
      <span>时间</span>
      <input v-model="form.time" type="time" />
      <small v-if="!form.time">留空即全天</small>
    </label>

    <label>
      <span>循环</span>
      <select v-model="form.repeatKind">
        <option value="none">不循环</option>
        <option value="weekly">每周</option>
        <option value="monthly">每月</option>
        <option value="yearly">每年</option>
      </select>
    </label>

    <template v-if="form.repeatKind !== 'none'">
      <label>
        <span>结束</span>
        <select v-model="form.endType">
          <option value="always">永远</option>
          <option value="count">N 次</option>
          <option value="until">截止日期</option>
        </select>
      </label>
      <label v-if="form.endType === 'count'">
        <span>次数</span>
        <input v-model.number="form.endCount" type="number" min="1" />
      </label>
      <label v-if="form.endType === 'until'">
        <span>截止</span>
        <input v-model="form.endDate" type="date" />
      </label>
    </template>

    <label>
      <span>提醒</span>
      <select v-model="form.alarmStyle">
        <option value="flash">挂件闪烁</option>
        <option value="fullscreen">全屏强提醒</option>
      </select>
      <button v-if="form.alarmStyle === 'fullscreen'" type="button" class="preview-btn" @click="previewAlert">预览</button>
    </label>

    <div class="actions">
      <button v-if="isEdit" class="delete" @click="deleteTip">删除</button>
      <button class="cancel" @click="cancel">取消</button>
      <button class="save" @click="save" :disabled="!canSave">保存</button>
    </div>
  </div>
</template>

<style scoped>
.add-tip {
  padding: 16px;
  width: 100vw;
  height: 100vh;
  background: #FAF8F5;
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
}
h2 {
  margin: 0 0 4px;
  font-size: 14px;
  color: #3D3A36;
  font-weight: 500;
}
label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #8A857E;
}
label.note-row { align-items: flex-start; }
label > span { width: 40px; flex-shrink: 0; padding-top: 4px; }
input, select, textarea {
  flex: 1;
  padding: 5px 8px;
  border: 1px solid #E8E4DE;
  border-radius: 4px;
  font-size: 12px;
  background: white;
  color: #3D3A36;
  font-family: inherit;
}
textarea { resize: vertical; min-height: 50px; }
input[type="time"], input[type="number"] { max-width: 110px; flex: 0 0 110px; }
small { color: #B6AFA5; font-size: 10px; }
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: auto;
  padding-top: 12px;
}
.actions button {
  padding: 6px 16px;
  border-radius: 4px;
  border: 1px solid #E8E4DE;
  background: white;
  cursor: pointer;
  font-size: 12px;
  color: #3D3A36;
  font-family: inherit;
}
.actions .save { background: #C6A98C; color: white; border-color: #C6A98C; }
.actions .save:disabled { opacity: 0.4; cursor: not-allowed; }
.actions .cancel:hover { background: #F2EFEB; }
.actions .delete { margin-right: auto; color: #D8917A; border-color: #E8C8BD; }
.actions .delete:hover { background: rgba(216, 145, 122, 0.1); }
.preview-btn {
  flex: 0 0 auto;
  padding: 4px 10px;
  background: white;
  border: 1px solid #C6A98C;
  color: #C6A98C;
  border-radius: 4px;
  cursor: pointer;
  font-size: 11px;
  font-family: inherit;
}
.preview-btn:hover { background: #C6A98C; color: white; }
</style>
