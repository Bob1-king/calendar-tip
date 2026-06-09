<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { useTipsStore } from '../stores/tips'
import { formatDate } from '../types/tip'
import type { Tip } from '../types/tip'

const tipsStore = useTipsStore()
const win = getCurrentWindow()

const params = new URLSearchParams(window.location.search)
const tipId = params.get('alert')
const isPreview = params.get('preview') === '1'
const previewTitle = params.get('title') || ''
const previewNote = params.get('note') || ''
const previewTime = params.get('time') || ''

const tip = ref<Tip | null>(null)

onMounted(async () => {
  if (!tipsStore.loaded) await tipsStore.load()
  if (tipId) {
    tip.value = tipsStore.tips.find(t => t.id === tipId) ?? null
  }
})

async function dismiss() {
  if (!isPreview && tipId) {
    await tipsStore.toggleComplete(tipId, formatDate(new Date()))
  }
  try { await win.close() } catch (e) { console.error(e) }
}

async function snooze() {
  try { await win.close() } catch (e) { console.error(e) }
}

const display = {
  title: () => tip.value?.title || previewTitle || '示例提醒',
  note: () => tip.value?.note || previewNote || '',
  time: () => tip.value?.time || previewTime || '全天',
}
</script>

<template>
  <div class="alert">
    <div class="content">
      <div class="badge">{{ isPreview ? '预览 · 全屏强提醒' : '⏰ 提醒' }}</div>
      <h1>{{ display.title() }}</h1>
      <p class="time">{{ display.time() }}</p>
      <p v-if="display.note()" class="note">{{ display.note() }}</p>
      <div class="actions">
        <button class="snooze" @click="snooze">稍后 10 分钟</button>
        <button class="ok" @click="dismiss">知道了</button>
      </div>
      <p v-if="isPreview" class="hint">这是预览，关闭后不影响任何 tip 数据</p>
    </div>
  </div>
</template>

<style>
html, body, #app { margin: 0; padding: 0; height: 100vh; overflow: hidden; background: transparent; }
</style>

<style scoped>
.alert {
  width: 100vw;
  height: 100vh;
  background: rgba(36, 32, 28, 0.82);
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: "PingFang SC", "Source Han Sans CN", -apple-system, sans-serif;
  animation: fade-in 0.3s ease-out;
}
@keyframes fade-in {
  from { background: rgba(36, 32, 28, 0); }
  to { background: rgba(36, 32, 28, 0.82); }
}
.content {
  background: #FAF8F5;
  border-radius: 18px;
  padding: 56px 64px;
  max-width: 600px;
  text-align: center;
  box-shadow: 0 24px 80px rgba(0, 0, 0, 0.4);
  animation: pop-in 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);
}
@keyframes pop-in {
  from { transform: scale(0.9); opacity: 0; }
  to { transform: scale(1); opacity: 1; }
}
.badge {
  display: inline-block;
  background: #D8917A;
  color: white;
  padding: 4px 16px;
  border-radius: 999px;
  font-size: 12px;
  letter-spacing: 1px;
  margin-bottom: 20px;
}
h1 {
  margin: 0 0 12px;
  font-size: 42px;
  font-weight: 500;
  color: #3D3A36;
  letter-spacing: 2px;
}
.time {
  font-size: 16px;
  color: #C6A98C;
  margin: 0 0 20px;
  font-weight: 500;
}
.note {
  font-size: 15px;
  color: #6E6962;
  margin: 0 0 36px;
  line-height: 1.7;
  white-space: pre-wrap;
  text-align: left;
  padding: 0 12px;
}
.actions { display: flex; gap: 12px; justify-content: center; }
.actions button {
  padding: 12px 28px;
  border-radius: 8px;
  font-size: 14px;
  font-family: inherit;
  border: 1px solid #E8E4DE;
  background: white;
  cursor: pointer;
  color: #3D3A36;
  transition: all 0.15s;
}
.actions .ok {
  background: #C6A98C;
  color: white;
  border-color: #C6A98C;
}
.actions .ok:hover { background: #B8997C; transform: translateY(-1px); }
.actions .snooze:hover { background: #F2EFEB; }
.hint { font-size: 11px; color: #B6AFA5; margin: 18px 0 0; }
</style>
