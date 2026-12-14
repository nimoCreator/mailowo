<template>
  <nav class="sidebar" aria-label="Konta">
    <div class="list">
      <button
        v-for="(a, i) in accounts"
        :key="a.id"
        class="tab"
        :class="{ active: a.id === activeId, asleep: status[a.id] === 'asleep', over: overIndex === i }"
        :title="tooltip(a)"
        draggable="true"
        @click="$emit('select', a.id)"
        @contextmenu.prevent="$emit('menu', a.id)"
        @dragstart="onDragStart(i, $event)"
        @dragover.prevent="overIndex = i"
        @dragleave="overIndex = overIndex === i ? null : overIndex"
        @drop.prevent="onDrop(i)"
        @dragend="dragIndex = overIndex = null"
      >
        <span class="indicator"></span>
        <div class="avatar-wrap">
          <AccountAvatar :account="a" :size="40" />
          <span v-if="(unread[a.id] ?? 0) > 0" class="badge">{{ badge(unread[a.id]!) }}</span>
        </div>
        <span class="name">{{ a.name }}</span>
      </button>

      <button class="add" title="Dodaj konto" @click="$emit('add')">+</button>
    </div>

    <button class="settings" title="Ustawienia" @click="$emit('settings')">
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path
          fill="currentColor"
          d="M12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7m7.43-2.53c.04-.32.07-.64.07-.97s-.03-.66-.07-1l2.11-1.63c.19-.15.24-.42.12-.64l-2-3.46c-.12-.22-.39-.31-.61-.22l-2.49 1c-.52-.39-1.06-.73-1.69-.98l-.37-2.65A.506.506 0 0 0 14 2h-4c-.25 0-.46.18-.5.42l-.37 2.65c-.63.25-1.17.59-1.69.98l-2.49-1c-.22-.09-.49 0-.61.22l-2 3.46c-.13.22-.07.49.12.64L4.57 11c-.04.34-.07.67-.07 1s.03.65.07.97l-2.11 1.66c-.19.15-.25.42-.12.64l2 3.46c.12.22.39.3.61.22l2.49-1.01c.52.4 1.06.74 1.69.99l.37 2.65c.04.24.25.42.5.42h4c.25 0 .46-.18.5-.42l.37-2.65c.63-.26 1.17-.59 1.69-.99l2.49 1.01c.22.08.49 0 .61-.22l2-3.46c.12-.22.07-.49-.12-.64z"
        />
      </svg>
    </button>
  </nav>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import AccountAvatar from './AccountAvatar.vue'
import type { Account, AccountStatus } from '@root/src/shared/types'

const props = defineProps<{
  accounts: Account[]
  activeId: string | null
  unread: Record<string, number | null>
  status: Record<string, AccountStatus>
}>()
const emit = defineEmits<{ select: [id: string]; menu: [id: string]; add: []; settings: []; reorder: [ids: string[]] }>()

const dragIndex = ref<number | null>(null)
const overIndex = ref<number | null>(null)

function badge(n: number): string {
  return n > 99 ? '99+' : String(n)
}

function tooltip(a: Account): string {
  const n = props.unread[a.id]
  const parts = [a.name]
  if (n != null) parts.push(n ? `${n} nieprzeczytanych` : 'brak nowych')
  if (props.status[a.id] === 'asleep') parts.push('uśpiona')
  return parts.join(' · ')
}

function onDragStart(i: number, e: DragEvent): void {
  dragIndex.value = i
  e.dataTransfer?.setData('text/plain', String(i))
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}

function onDrop(i: number): void {
  const from = dragIndex.value
  dragIndex.value = overIndex.value = null
  if (from === null || from === i) return
  const ids = props.accounts.map((a) => a.id)
  const [moved] = ids.splice(from, 1)
  ids.splice(i, 0, moved)
  emit('reorder', ids)
}
</script>

<style scoped>
.sidebar {
  width: 76px;
  height: 100%;
  background: var(--bg-sidebar);
  border-right: 1px solid var(--panel-border);
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 10px 0;
}
.list {
  flex: 1;
  width: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  scrollbar-width: none;
}
.tab {
  position: relative;
  width: 100%;
  padding: 6px 4px;
  background: none;
  border: 0;
  border-radius: 0;
  color: var(--text);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  cursor: pointer;
}
.tab:hover .avatar-wrap {
  transform: translateY(-1px);
}
.tab.over {
  box-shadow: inset 0 2px 0 var(--accent);
}
.indicator {
  position: absolute;
  left: 0;
  top: 12px;
  width: 4px;
  height: 0;
  border-radius: 0 4px 4px 0;
  background: var(--text);
  transition: height 0.15s;
}
.tab:hover .indicator {
  height: 12px;
  top: 20px;
}
.tab.active .indicator {
  height: 32px;
  top: 10px;
}
.avatar-wrap {
  position: relative;
  transition: transform 0.1s;
}
.tab.asleep .avatar-wrap {
  opacity: 0.6;
}
.badge {
  position: absolute;
  top: -5px;
  right: -7px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9px;
  background: var(--accent);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  line-height: 18px;
  text-align: center;
  border: 2px solid var(--bg-sidebar);
  box-sizing: content-box;
}
.name {
  max-width: 68px;
  font-size: 10.5px;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tab.active .name {
  color: var(--text);
}
.add {
  margin-top: 6px;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  border: 1px dashed var(--panel-border);
  background: none;
  color: var(--text-muted);
  font-size: 22px;
  cursor: pointer;
  flex-shrink: 0;
}
.add:hover {
  color: var(--text);
  border-color: var(--text-muted);
}
.settings {
  margin-top: 8px;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  border: 0;
  background: none;
  color: var(--text-muted);
  cursor: pointer;
  display: grid;
  place-items: center;
}
.settings:hover {
  color: var(--text);
  background: var(--hover);
}
</style>
