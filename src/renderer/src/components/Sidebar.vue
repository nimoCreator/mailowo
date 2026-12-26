<template>
  <nav class="sidebar" :aria-label="t('app.accounts')">
    <div class="list">
      <button
        v-for="(a, i) in accounts"
        :key="a.id"
        class="tab"
        :class="{ active: a.id === activeId, asleep: status[a.id] === 'asleep', over: overIndex === i }"
        :title="tooltip(a, i)"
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
          <Transition name="badge">
            <span v-if="(unread[a.id] ?? 0) > 0" :key="unread[a.id]!" class="badge">{{ badge(unread[a.id]!) }}</span>
          </Transition>
          <span v-if="failed.includes(a.id)" class="warn" aria-hidden="true">!</span>
        </div>
        <span class="name">{{ a.name }}</span>
      </button>

      <button class="add" :title="t('sidebar.add')" :aria-label="t('sidebar.add')" @click="$emit('add')">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </div>

    <button
      v-if="accounts.length"
      class="tool refresh"
      :class="{ busy: refreshing }"
      :disabled="refreshing"
      :title="refreshing ? t('sidebar.refreshing') : `${t('sidebar.refreshAll')} (Ctrl+Shift+R)`"
      :aria-label="t('sidebar.refreshAll')"
      @click="$emit('refresh')"
    >
      <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true">
        <path
          fill="currentColor"
          d="M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4z"
        />
      </svg>
    </button>
    <button class="tool theme" :title="theme === 'dark' ? t('sidebar.toLight') : t('sidebar.toDark')" @click="$emit('toggleTheme')">
      <Transition name="spin" mode="out-in">
        <svg v-if="theme === 'dark'" key="moon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path fill="currentColor" d="M12.1 22c-5.5 0-10-4.5-10-10 0-4.6 3.1-8.5 7.5-9.7.4-.1.8.1 1 .4.2.3.2.8-.1 1.1A7.3 7.3 0 0 0 20.2 14c.3-.3.8-.3 1.1-.1.3.2.5.6.4 1-1.2 4.3-5.1 7.1-9.6 7.1z" />
        </svg>
        <svg v-else key="sun" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <circle cx="12" cy="12" r="4.5" fill="currentColor" />
          <path stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
        </svg>
      </Transition>
    </button>
    <button class="tool settings" :title="t('sidebar.settings')" @click="$emit('settings')">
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
import { t } from '@/i18n'
import type { Account, AccountStatus } from '@root/src/shared/types'

const props = defineProps<{
  accounts: Account[]
  activeId: string | null
  unread: Record<string, number | null>
  status: Record<string, AccountStatus>
  failed: string[]
  refreshing: boolean
  theme: 'dark' | 'light'
}>()
const emit = defineEmits<{ select: [id: string]; menu: [id: string]; add: []; settings: []; toggleTheme: []; refresh: []; reorder: [ids: string[]] }>()

const dragIndex = ref<number | null>(null)
const overIndex = ref<number | null>(null)

function badge(n: number): string {
  return n > 99 ? '99+' : String(n)
}

function tooltip(a: Account, i: number): string {
  const n = props.unread[a.id]
  const parts = [i < 9 ? `${a.name} (Ctrl+${i + 1})` : a.name]
  if (n != null) parts.push(n ? t('sidebar.unread', { n }) : t('sidebar.noUnread'))
  if (props.failed.includes(a.id)) parts.push(t('sidebar.failed'))
  if (props.status[a.id] === 'asleep') parts.push(t('sidebar.asleep'))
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
  transition: background-color var(--t-rest);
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
  padding-top: 6px;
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
  gap: 5px;
  cursor: pointer;
}
.tab.over {
  box-shadow: inset 0 2px 0 var(--accent);
}
.indicator {
  position: absolute;
  left: 0;
  top: 26px;
  width: 4px;
  height: 0;
  border-radius: 0 4px 4px 0;
  background: var(--accent);
  transition:
    height var(--t-rest) var(--ease-pop),
    top var(--t-rest) var(--ease-pop);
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
  /* Ten sam kształt co ikonka (squircle 12px), żeby obwódka aktywnej skrzynki szła po jej krawędzi. */
  border-radius: 12px;
  transition:
    transform var(--t-hover) var(--ease-pop),
    box-shadow var(--t-rest),
    opacity var(--t-rest),
    filter var(--t-rest);
}
.tab:hover .avatar-wrap {
  transform: translateY(-2px) scale(1.05);
}
.tab:active .avatar-wrap {
  transform: scale(0.94);
}
.tab.active .avatar-wrap {
  box-shadow:
    0 0 0 2px var(--bg-sidebar),
    0 0 0 4px var(--accent);
}
.tab.asleep .avatar-wrap {
  opacity: 0.55;
  filter: grayscale(0.6);
}
.badge {
  position: absolute;
  top: -5px;
  right: -7px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9px;
  background: var(--badge);
  color: #fff;
  font-size: 11px;
  font-weight: 800;
  line-height: 18px;
  text-align: center;
  border: 2px solid var(--bg-sidebar);
  box-sizing: content-box;
}
.badge-enter-active {
  animation: badge-bounce 0.5s var(--ease-pop);
}
.badge-leave-active {
  display: none;
}
@keyframes badge-bounce {
  0% {
    transform: scale(0.3);
  }
  60% {
    transform: scale(1.25);
  }
  100% {
    transform: scale(1);
  }
}
.name {
  max-width: 68px;
  font-size: 10.5px;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: color var(--t-hover);
}
.tab.active .name {
  color: var(--text);
  font-weight: 700;
}
.add {
  margin-top: 6px;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 1.5px dashed var(--panel-border);
  background: none;
  color: var(--text-muted);
  padding: 0;
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
  transition:
    color var(--t-hover),
    border-color var(--t-hover),
    transform var(--t-hover) var(--ease-pop),
    background-color var(--t-hover);
}
.add:hover {
  color: var(--accent);
  border-color: var(--accent);
  background: var(--accent-soft);
  transform: rotate(90deg);
}
.tool {
  margin-top: 6px;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 0;
  background: none;
  color: var(--text-muted);
  cursor: pointer;
  display: grid;
  place-items: center;
  transition:
    color var(--t-hover),
    background-color var(--t-hover),
    transform var(--t-active);
}
.tool:hover {
  color: var(--text);
  background: var(--hover);
}
.tool:active {
  transform: scale(0.9);
}
.settings:hover svg {
  transform: rotate(60deg);
}
.settings svg {
  transition: transform var(--t-rest) var(--ease-pop);
}
.theme:hover,
.refresh:hover,
.refresh.busy {
  color: var(--accent);
}
.refresh.busy {
  cursor: default;
}
.refresh.busy svg {
  animation: refresh-spin 0.9s linear infinite;
}
@keyframes refresh-spin {
  to {
    transform: rotate(360deg);
  }
}
.warn {
  position: absolute;
  right: -5px;
  bottom: -4px;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: #f29900;
  color: #fff;
  font-size: 11px;
  font-weight: 800;
  line-height: 15px;
  text-align: center;
  border: 2px solid var(--bg-sidebar);
  box-sizing: content-box;
}
.spin-enter-active,
.spin-leave-active {
  transition:
    transform 0.2s,
    opacity 0.2s;
}
.spin-enter-from {
  transform: rotate(-90deg) scale(0.5);
  opacity: 0;
}
.spin-leave-to {
  transform: rotate(90deg) scale(0.5);
  opacity: 0;
}
</style>
