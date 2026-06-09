import { defineStore } from 'pinia'
import { ref } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { emit, listen } from '@tauri-apps/api/event'
import type { Tip } from '../types/tip'

export const useTipsStore = defineStore('tips', () => {
  const tips = ref<Tip[]>([])
  const loaded = ref(false)

  async function load() {
    try {
      const json = await invoke<string>('load_tips')
      tips.value = JSON.parse(json) as Tip[]
      loaded.value = true
    } catch (e) {
      console.error('failed to load tips:', e)
      tips.value = []
      loaded.value = true
    }
  }

  async function persist(silent = false) {
    try {
      await invoke('save_tips', {
        content: JSON.stringify(tips.value, null, 2),
      })
      if (!silent) await emit('tips-changed')
    } catch (e) {
      console.error('failed to save tips:', e)
    }
  }

  async function add(tip: Tip) {
    tips.value.push(tip)
    await persist()
  }

  async function update(id: string, patch: Partial<Tip>) {
    const i = tips.value.findIndex(t => t.id === id)
    if (i >= 0) {
      tips.value[i] = { ...tips.value[i], ...patch }
      await persist()
    }
  }

  async function remove(id: string) {
    tips.value = tips.value.filter(t => t.id !== id)
    await persist()
  }

  async function toggleComplete(id: string, date: string) {
    const i = tips.value.findIndex(t => t.id === id)
    if (i < 0) return
    const t = tips.value[i]
    const completed = new Set(t.completed)
    if (completed.has(date)) completed.delete(date)
    else completed.add(date)
    tips.value[i] = { ...t, completed: [...completed] }
    await persist()
  }

  listen('tips-changed', () => {
    load()
  })

  return { tips, loaded, load, add, update, remove, toggleComplete }
})
