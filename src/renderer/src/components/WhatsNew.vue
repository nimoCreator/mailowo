<template>
  <div class="backdrop" @click.self="$emit('close')">
    <section class="dialog" role="dialog" aria-labelledby="whats-new-title">
      <header>
        <h2 id="whats-new-title">✨ {{ t('whatsNew.title') }}</h2>
        <button class="close" :aria-label="t('common.close')" @click="$emit('close')">✕</button>
      </header>
      <div class="entries">
        <article v-for="entry in entries" :key="entry.version" class="entry">
          <h3>
            {{ t('whatsNew.version', { v: entry.version }) }}
            <span class="date">{{ formatDate(entry.date) }}</span>
          </h3>
          <ul>
            <li v-for="(change, i) in entry.changes" :key="i">{{ change }}</li>
          </ul>
        </article>
      </div>
      <footer>
        <button class="btn primary" @click="$emit('close')">{{ t('common.ok') }}</button>
      </footer>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { formatDate, type ChangelogEntry } from '@/changelog'
import { t } from '@/i18n'

defineProps<{ entries: ChangelogEntry[] }>()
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
  backdrop-filter: blur(4px);
  display: grid;
  place-items: center;
  animation: fade-in 0.2s both;
}
.dialog {
  width: min(560px, 90vw);
  max-height: 80vh;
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
}
.close {
  background: none;
  border: 0;
  color: var(--text-muted);
  cursor: pointer;
  font-size: 16px;
}
.entries {
  overflow-y: auto;
  padding: var(--unit-s) var(--unit-l) var(--unit-l);
}
.entry h3 {
  font-size: 15px;
  margin: var(--unit-m) 0 var(--unit-s);
  display: flex;
  gap: var(--unit-s);
  align-items: baseline;
}
.date {
  color: var(--text-muted);
  font-weight: 400;
  font-size: 13px;
}
footer {
  display: flex;
  justify-content: flex-end;
  padding: var(--unit-m) var(--unit-l);
  border-top: 1px solid var(--panel-border);
}
.ok {
  padding: 6px 20px;
  border-radius: 8px;
  border: 0;
  background: var(--accent);
  color: var(--accent-text);
  cursor: pointer;
}
ul {
  margin: 0;
  padding-left: 20px;
  line-height: 1.6;
}
</style>
