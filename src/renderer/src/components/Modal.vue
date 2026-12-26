<template>
  <div class="backdrop" @mousedown.self="$emit('close')">
    <section class="dialog" role="dialog" :aria-label="title" :style="{ width }">
      <header>
        <h2>{{ title }}</h2>
        <button class="close" :aria-label="t('common.close')" @click="$emit('close')">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>
      <div class="body"><slot /></div>
      <footer v-if="$slots.footer"><slot name="footer" /></footer>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { t } from '@/i18n'

withDefaults(defineProps<{ title: string; width?: string }>(), { width: 'min(520px, 92vw)' })
const emit = defineEmits<{ close: [] }>()

const onKey = (e: KeyboardEvent): void => {
  if (e.key === 'Escape') emit('close')
}
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  background: rgb(0 0 0 / 0.5);
  display: grid;
  place-items: center;
  z-index: 10;
  backdrop-filter: blur(4px);
  animation: fade-in 0.2s both;
}
.dialog {
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  background: var(--panel);
  border: 1px solid var(--panel-border);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  animation: pop-in 0.3s var(--ease-pop) both;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--unit-m) var(--unit-l);
  border-bottom: 1px solid var(--panel-border);
}
h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 800;
}
.close {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: none;
  border: 0;
  color: var(--text-muted);
  padding: 0;
  display: grid;
  place-items: center;
  cursor: pointer;
  transition:
    background-color var(--t-hover),
    color var(--t-hover),
    transform var(--t-hover);
}
.close:hover {
  background: var(--hover);
  color: var(--text);
  transform: rotate(90deg);
}
.body {
  overflow-y: auto;
  padding: var(--unit-m) var(--unit-l) var(--unit-l);
}
footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--unit-s);
  padding: var(--unit-m) var(--unit-l);
  border-top: 1px solid var(--panel-border);
}
</style>
