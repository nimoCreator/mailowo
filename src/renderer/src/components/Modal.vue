<template>
  <div class="backdrop" @mousedown.self="$emit('close')">
    <section class="dialog" role="dialog" :aria-label="title" :style="{ width }">
      <header>
        <h2>{{ title }}</h2>
        <button class="close" aria-label="Zamknij" @click="$emit('close')">✕</button>
      </header>
      <div class="body"><slot /></div>
      <footer v-if="$slots.footer"><slot name="footer" /></footer>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'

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
}
.dialog {
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  background: var(--panel);
  border: 1px solid var(--panel-border);
  border-radius: var(--radius);
  box-shadow: 0 20px 60px rgb(0 0 0 / 0.35);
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
  font-size: 17px;
}
.close {
  background: none;
  border: 0;
  color: var(--text-muted);
  cursor: pointer;
  font-size: 16px;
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
