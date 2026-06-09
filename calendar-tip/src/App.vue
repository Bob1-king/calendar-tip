<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { useTipsStore } from './stores/tips'
import Widget from './views/Widget.vue'
import Manager from './views/Manager.vue'
import AddTip from './views/AddTip.vue'
import Alert from './views/Alert.vue'

const label = ref<string>('widget')
const tipsStore = useTipsStore()

onMounted(async () => {
  try {
    label.value = getCurrentWindow().label
  } catch (e) {
    console.warn('cannot read window label:', e)
  }
  await tipsStore.load()
})
</script>

<template>
  <Widget v-if="label === 'widget'" />
  <Manager v-else-if="label === 'manager'" />
  <AddTip v-else-if="label === 'add-tip'" />
  <Alert v-else-if="label === 'alert'" />
  <Widget v-else />
</template>

<style>
html, body, #app {
  margin: 0;
  padding: 0;
  height: 100vh;
  background: transparent;
  overflow: hidden;
}
* { box-sizing: border-box; }
:root {
  font-family: "PingFang SC", "Source Han Sans CN", -apple-system,
    BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #3D3A36;
  -webkit-font-smoothing: antialiased;
  user-select: none;
  -webkit-user-select: none;
}
input, textarea, select {
  user-select: text;
  -webkit-user-select: text;
}
</style>
