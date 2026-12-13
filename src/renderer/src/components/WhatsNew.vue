<template>
  <div class="backdrop" @click.self="$emit('close')">
    <section class="dialog" role="dialog" aria-labelledby="whats-new-title">
      <header>
        <h2 id="whats-new-title">Co nowego</h2>
        <button class="close" aria-label="Zamknij" @click="$emit('close')">✕</button>
      </header>
      <div class="entries">
        <article v-for="entry in entries" :key="entry.version" class="entry">
          <h3>
            Wersja {{ entry.version }}
            <span class="date">{{ formatDate(entry.date) }}</span>
          </h3>
          <ul>
            <li v-for="(change, i) in entry.changes" :key="i">{{ change }}</li>
          </ul>
        </article>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { formatDate, type ChangelogEntry } from '@/changelog'

defineProps<{ entries: ChangelogEntry[] }>()
defineEmits<{ close: [] }>()
</script>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  background: rgb(0 0 0 / 0.5);
  display: grid;
  place-items: center;
}
.dialog {
  width: min(560px, 90vw);
  max-height: 80vh;
  display: flex;
  flex-direction: column;
  background: var(--panel);
  border: 1px solid var(--panel-border);
  border-radius: var(--radius);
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
ul {
  margin: 0;
  padding-left: 20px;
  line-height: 1.6;
}
</style>
