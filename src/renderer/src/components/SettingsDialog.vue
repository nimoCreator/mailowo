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
    <div v-if="notifyResult" class="line">
      <p class="hint">
        {{ notifyResult.ok ? t('settings.notifySent') : t('settings.notifyFailed', { error: notifyResult.error }) }}
      </p>
      <button class="btn small" @click="openNotifySettings">{{ t('settings.notifyOpen') }}</button>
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

    <h3>{{ t('sync.title') }}</h3>
    <div class="box" :class="{ on: syncSt?.connected }">
      <p class="muted flush">{{ t('sync.about') }}</p>
      <template v-if="syncSt?.connected">
        <div class="status"><span class="dot" :class="{ live: !syncSt.error }"></span>{{ t('sync.connectedAs', { user: syncSt.user ?? '' }) }}</div>
        <p class="muted flush">{{ syncSt.busy ? t('sync.syncing') : syncSt.lastSyncedAt ? t('sync.last', { time: fmtTime(syncSt.lastSyncedAt) }) : t('sync.never') }}</p>
        <div class="mcp-actions flush">
          <button class="btn small" :disabled="syncSt.busy" @click="syncNow">🔄 {{ t('sync.now') }}</button>
          <button class="btn small danger" @click="syncDisconnect">{{ t('sync.disconnect') }}</button>
        </div>
      </template>
      <template v-else>
        <label class="field token">
          <span>
            {{ t('sync.tokenLabel') }} ·
            <a href="https://github.com/settings/tokens/new?scopes=gist&description=Mailowo" target="_blank">{{ t('sync.createToken') }} ↗</a>
          </span>
          <input v-model="syncToken" type="password" autocomplete="off" placeholder="ghp_…" />
        </label>
        <button class="btn primary small" :disabled="!syncToken.trim() || connecting" @click="syncConnect">
          {{ connecting ? t('sync.connecting') : t('sync.connect') }}
        </button>
      </template>
      <p v-if="syncSt?.error" class="err">{{ syncSt.error }}</p>
    </div>

    <h3>{{ t('mcp.title') }}</h3>
    <div class="mcp" :class="{ on: settings.mcpEnabled }">
      <label class="check">
        <input type="checkbox" :checked="settings.mcpEnabled" @change="toggleMcp" />
        <strong>{{ t('mcp.enable') }}</strong>
      </label>
      <p class="muted">{{ t('mcp.about') }}</p>
      <template v-if="settings.mcpEnabled && mcpInfo">
        <div class="status"><span class="dot" :class="{ live: mcpInfo.running }"></span>{{ mcpInfo.running ? t('mcp.running') : t('mcp.stopped') }}</div>
        <div class="mcp-actions">
          <button class="btn primary small" :disabled="mcpInfo.desktopInstalled && !mcpMsg" @click="installDesktop">
            {{ mcpInfo.desktopInstalled ? '✓ ' + t('mcp.alreadyInstalled') : '✨ ' + t('mcp.installDesktop') }}
          </button>
          <button class="btn small" @click="copy(mcpInfo.desktopConfig)">{{ t('mcp.copyConfig') }}</button>
          <button class="btn small" @click="copy(mcpInfo.codeCommand)">{{ t('mcp.copyCommand') }}</button>
        </div>
        <p v-if="mcpMsg" class="note">{{ mcpMsg }}</p>
        <p class="muted">{{ t('mcp.try') }}</p>
      </template>
    </div>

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
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import Modal from './Modal.vue'
import LanguageSwitch from './LanguageSwitch.vue'
import { t } from '@/i18n'
import type { MessageKey } from '@root/src/shared/i18n'
import type { AppInfo, McpInfo, NotifyTestResult, Settings, SyncStatus, Theme, UpdateStatus } from '@root/src/shared/types'

const props = defineProps<{ settings: Settings }>()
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
const openNotifySettings = (): Promise<void> => window.mailowo.openNotificationSettings()
const notifyResult = ref<NotifyTestResult | null>(null)
async function testNotify(): Promise<void> {
  notifyResult.value = await window.mailowo.testNotification()
}

const mcpInfo = ref<McpInfo | null>(null)
const mcpMsg = ref('')
async function refreshMcp(): Promise<void> {
  mcpInfo.value = await window.mailowo.getMcpInfo()
}
async function toggleMcp(e: Event): Promise<void> {
  await window.mailowo.updateSettings({ mcpEnabled: (e.target as HTMLInputElement).checked })
  mcpMsg.value = ''
  setTimeout(() => void refreshMcp(), 300)
}
async function installDesktop(): Promise<void> {
  const r = await window.mailowo.installMcpDesktop()
  mcpMsg.value = r.ok ? t('mcp.installed') : r.error ?? ''
  await refreshMcp()
}
async function copy(text: string): Promise<void> {
  await window.mailowo.copyText(text)
  mcpMsg.value = t('mcp.copied')
}
watch(() => props.settings.mcpEnabled, () => void refreshMcp())

const syncSt = ref<SyncStatus | null>(null)
const syncToken = ref('')
const connecting = ref(false)
let offSync: (() => void) | null = null
const fmtTime = (ms: number): string => new Date(ms).toLocaleString(props.settings.language === 'pl' ? 'pl-PL' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' })
async function syncConnect(): Promise<void> {
  connecting.value = true
  try {
    syncSt.value = await window.mailowo.syncConnect(syncToken.value)
    if (syncSt.value.connected) syncToken.value = ''
  } finally {
    connecting.value = false
  }
}
async function syncDisconnect(): Promise<void> {
  syncSt.value = await window.mailowo.syncDisconnect()
}
async function syncNow(): Promise<void> {
  syncSt.value = await window.mailowo.syncNow()
}

onMounted(async () => {
  off = window.mailowo.onUpdateStatus((s) => (update.value = s))
  info.value = await window.mailowo.getInfo()
  await refreshMcp()
  syncSt.value = await window.mailowo.getSyncStatus()
  offSync = window.mailowo.onSyncStatus((st) => (syncSt.value = st))
})
onUnmounted(() => {
  off?.()
  offSync?.()
})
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
.line .hint {
  margin: 0;
  font-size: 12.5px;
  color: var(--text-muted);
}
.line .btn {
  flex-shrink: 0;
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
.box,
.mcp {
  padding: var(--unit-m);
  border: 1px solid var(--panel-border);
  border-radius: var(--radius);
  transition:
    border-color var(--t-rest),
    background-color var(--t-rest);
}
.box.on,
.mcp.on {
  border-color: var(--accent);
  background: var(--accent-soft);
}
.mcp p.muted {
  margin: 4px 0 0 26px;
}
.status {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 12px 0 0 26px;
  font-weight: 600;
}
.dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--text-muted);
}
.dot.live {
  background: #8ed14f;
  box-shadow: 0 0 0 0 rgb(142 209 79 / 0.6);
  animation: pulse 1.8s infinite;
}
@keyframes pulse {
  70% {
    box-shadow: 0 0 0 8px rgb(142 209 79 / 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgb(142 209 79 / 0);
  }
}
.flush {
  margin-left: 0 !important;
}
.box p.muted {
  margin: 0 0 10px;
}
.box .status {
  margin-left: 0;
  margin-bottom: 4px;
}
.token a,
.box a {
  color: var(--accent);
}
.err {
  margin: 10px 0 0;
  color: var(--danger);
  font-size: 12.5px;
  font-weight: 600;
}
.box .btn:not(.primary),
.mcp-actions .btn:not(.primary) {
  background: var(--panel);
}
.mcp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0 0 26px;
}
.note {
  margin: 10px 0 0 26px;
  color: var(--accent);
  font-weight: 600;
  font-size: 12.5px;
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
