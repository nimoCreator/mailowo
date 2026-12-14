<template>
  <Modal :title="t('settings.title')" @close="$emit('close')">
    <h3>{{ t('settings.look') }}</h3>
    <div class="line">
      <span>{{ t('settings.theme') }}</span>
      <div class="segmented" role="radiogroup">
        <button
          v-for="th in themes"
          :key="th.id"
          type="button"
          role="radio"
          :aria-checked="settings.theme === th.id"
          :class="{ active: settings.theme === th.id }"
          @click="set({ theme: th.id })"
        >
          <span aria-hidden="true">{{ th.icon }}</span>{{ t(th.label) }}
        </button>
      </div>
    </div>
    <div class="line">
      <span>{{ t('settings.language') }}</span>
      <LanguageSwitch :language="settings.language" @change="(l) => set({ language: l })" />
    </div>

    <h3>{{ t('settings.startup') }}</h3>
    <label class="check">
      <input type="checkbox" :checked="settings.autostart" @change="toggle('autostart', $event)" />
      {{ t('settings.autostart') }}
    </label>
    <label class="check">
      <input type="checkbox" :checked="settings.closeToTray" @change="toggle('closeToTray', $event)" />
      {{ t('settings.closeToTray') }}
    </label>

    <h3>{{ t('settings.notifications') }}</h3>
    <div class="line">
      <label class="check">
        <input type="checkbox" :checked="settings.notifications" @change="toggle('notifications', $event)" />
        {{ t('settings.notify') }}
      </label>
      <button class="btn small" @click="testNotify">🔔 {{ t('settings.notifyTest') }}</button>
    </div>

    <h3>{{ t('settings.memory') }}</h3>
    <div class="row">
      <label class="field">
        <span>{{ t('settings.sleepAfter') }}</span>
        <select :value="settings.sleepAfterMin" @change="setNum('sleepAfterMin', $event)">
          <option :value="0">{{ t('settings.never') }}</option>
          <option v-for="n in [5, 10, 30]" :key="n" :value="n">{{ t('settings.minutesAfter', { n }) }}</option>
          <option :value="60">{{ t('settings.hourAfter') }}</option>
        </select>
      </label>
      <label class="field">
        <span>{{ t('settings.checkEvery') }}</span>
        <select :value="settings.checkEveryMin" @change="setNum('checkEveryMin', $event)">
          <option v-for="n in [2, 5, 10, 15]" :key="n" :value="n">{{ t('settings.minutes', { n }) }}</option>
        </select>
      </label>
    </div>
    <p class="muted">{{ t('settings.memoryHint') }}</p>

    <h3>{{ t('settings.about') }}</h3>
    <div class="about">
      <div>
        <strong>Mailowo {{ info?.version }}</strong>
        <div class="muted">{{ updateText }}</div>
      </div>
      <button v-if="update.state === 'ready'" class="btn primary" @click="install">{{ t('settings.restart') }}</button>
      <button v-else-if="update.state !== 'dev'" class="btn" :disabled="busy" @click="check">{{ t('settings.checkUpdates') }}</button>
    </div>
    <div class="links">
      <button class="link" @click="$emit('whatsNew')">{{ t('settings.history') }}</button>
      <button class="link" @click="openLogs">{{ t('settings.logs') }}</button>
    </div>
  </Modal>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import Modal from './Modal.vue'
import LanguageSwitch from './LanguageSwitch.vue'
import { t } from '@/i18n'
import type { MessageKey } from '@root/src/shared/i18n'
import type { AppInfo, Settings, Theme, UpdateStatus } from '@root/src/shared/types'

defineProps<{ settings: Settings }>()
defineEmits<{ close: []; whatsNew: [] }>()

const themes: Array<{ id: Theme; label: MessageKey; icon: string }> = [
  { id: 'light', label: 'settings.light', icon: '☀️' },
  { id: 'dark', label: 'settings.dark', icon: '🌙' },
  { id: 'system', label: 'settings.system', icon: '💻' },
]

const info = ref<AppInfo | null>(null)
const update = ref<UpdateStatus>({ state: 'idle' })
let off: (() => void) | null = null

const busy = computed(() => update.value.state === 'checking' || update.value.state === 'downloading')
const updateText = computed(() => {
  const s = update.value
  switch (s.state) {
    case 'dev':
      return t('update.dev')
    case 'checking':
      return t('update.checking')
    case 'latest':
      return t('update.latest')
    case 'downloading':
      return t('update.downloading', { version: s.version ?? '', percent: s.percent ? ` (${Math.round(s.percent)}%)` : '' })
    case 'ready':
      return t('update.ready', { version: s.version })
    case 'error':
      return t(s.message)
    default:
      return t('update.idle')
  }
})

function set(patch: Partial<Settings>): void {
  void window.mailowo.updateSettings(patch)
}
function toggle(key: 'autostart' | 'closeToTray' | 'notifications', e: Event): void {
  set({ [key]: (e.target as HTMLInputElement).checked })
}
function setNum(key: 'sleepAfterMin' | 'checkEveryMin', e: Event): void {
  set({ [key]: Number((e.target as HTMLSelectElement).value) })
}
const check = (): Promise<void> => window.mailowo.checkForUpdates()
const install = (): Promise<void> => window.mailowo.installUpdate()
const openLogs = (): Promise<void> => window.mailowo.openLogs()
const testNotify = (): Promise<void> => window.mailowo.testNotification()

onMounted(async () => {
  off = window.mailowo.onUpdateStatus((s) => (update.value = s))
  info.value = await window.mailowo.getInfo()
})
onUnmounted(() => off?.())
</script>

<style scoped>
h3 {
  font-size: 13px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-muted);
  margin: var(--unit-l) 0 var(--unit-s);
}
.line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--unit-m);
  margin-bottom: var(--unit-s);
}
.line > span {
  font-weight: 600;
}
.line .check {
  margin: 0;
}
.btn.small {
  padding: 5px 12px;
  font-size: 12.5px;
}
h3:first-child {
  margin-top: var(--unit-s);
}
.row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--unit-m);
}
.muted {
  color: var(--text-muted);
  font-size: 12.5px;
  line-height: 1.5;
}
p.muted {
  margin: -8px 0 0;
}
.about {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--unit-m);
  padding: var(--unit-m);
  border: 1px solid var(--panel-border);
  border-radius: var(--radius);
}
.links {
  display: flex;
  gap: var(--unit-l);
  margin-top: var(--unit-m);
}
.link {
  background: none;
  border: 0;
  padding: 0;
  color: var(--accent);
  cursor: pointer;
  font: inherit;
  font-weight: 600;
}
.link:hover {
  text-decoration: underline;
}
</style>
