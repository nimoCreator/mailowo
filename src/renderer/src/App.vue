<template>
  <div class="layout">
    <nav class="sidebar" aria-label="Konta">
      <div class="logo" title="Mailowo">M</div>
      <button class="add" title="Dodawanie kont pojawi się w wersji 0.1" disabled>+</button>
    </nav>

    <main class="content">
      <section class="panel">
        <h1>Mailowo <span class="version">v{{ info?.version }}</span></h1>
        <p class="muted">
          Wszystkie skrzynki pocztowe w jednym oknie. Dodawanie kont pojawi się w kolejnej wersji.
        </p>

        <div class="update">
          <span>{{ updateText }}</span>
          <button v-if="update.state === 'ready'" class="primary" @click="install">Uruchom ponownie</button>
          <button v-else-if="update.state !== 'dev'" :disabled="busy" @click="check">Sprawdź aktualizacje</button>
        </div>

        <div class="links">
          <button class="link" @click="showWhatsNew = true">Co nowego?</button>
          <button class="link muted-link" @click="openLogs">Pokaż dziennik błędów</button>
        </div>
      </section>
    </main>

    <WhatsNew v-if="showWhatsNew" :entries="changelog" @close="closeWhatsNew" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import WhatsNew from '@/components/WhatsNew.vue'
import { changelog } from '@/changelog'
import type { AppInfo, UpdateStatus } from '@root/src/shared/types'

const info = ref<AppInfo | null>(null)
const update = ref<UpdateStatus>({ state: 'idle' })
const showWhatsNew = ref(false)
let unsubscribe: (() => void) | null = null

const busy = computed(() => update.value.state === 'checking' || update.value.state === 'downloading')

const updateText = computed(() => {
  const s = update.value
  switch (s.state) {
    case 'dev':
      return 'Tryb deweloperski: aktualizacje są wyłączone.'
    case 'checking':
      return 'Sprawdzam aktualizacje…'
    case 'latest':
      return 'Masz najnowszą wersję.'
    case 'downloading':
      return `Pobieram wersję ${s.version ?? ''}${s.percent ? ` (${Math.round(s.percent)}%)` : ''}…`
    case 'ready':
      return `Wersja ${s.version} jest gotowa do instalacji.`
    case 'error':
      return s.message
    default:
      return ''
  }
})

async function check(): Promise<void> {
  await window.mailowo.checkForUpdates()
}

async function openLogs(): Promise<void> {
  await window.mailowo.openLogs()
}

async function install(): Promise<void> {
  await window.mailowo.installUpdate()
}

async function closeWhatsNew(): Promise<void> {
  showWhatsNew.value = false
  if (info.value) await window.mailowo.markVersionSeen(info.value.version)
}

onMounted(async () => {
  unsubscribe = window.mailowo.onUpdateStatus((s) => (update.value = s))
  info.value = await window.mailowo.getInfo()
  // „Co nowego” tylko po aktualizacji. Przy pierwszym uruchomieniu po prostu zapamiętaj wersję.
  if (info.value.lastSeenVersion === null) await window.mailowo.markVersionSeen(info.value.version)
  else if (info.value.lastSeenVersion !== info.value.version) showWhatsNew.value = true
})

onUnmounted(() => unsubscribe?.())
</script>

<style scoped>
.layout {
  display: grid;
  grid-template-columns: 72px 1fr;
  height: 100%;
}
.sidebar {
  background: var(--bg-sidebar);
  border-right: 1px solid var(--panel-border);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--unit-m);
  padding: var(--unit-m) 0;
}
.logo {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  background: var(--accent);
  color: var(--accent-text);
  font-weight: 700;
  font-size: 20px;
}
.add {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  border: 1px dashed var(--panel-border);
  background: none;
  color: var(--text-muted);
  font-size: 22px;
}
.content {
  display: grid;
  place-items: center;
  padding: var(--unit-l);
}
.panel {
  width: min(520px, 100%);
  background: var(--panel);
  border: 1px solid var(--panel-border);
  border-radius: var(--radius);
  padding: var(--unit-l);
}
h1 {
  margin: 0 0 var(--unit-s);
  font-size: 22px;
}
.version {
  color: var(--text-muted);
  font-weight: 400;
  font-size: 15px;
}
.muted {
  color: var(--text-muted);
  line-height: 1.5;
}
.update {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--unit-m);
  margin: var(--unit-l) 0 var(--unit-m);
  padding: var(--unit-m);
  border-radius: var(--radius);
  border: 1px solid var(--panel-border);
}
.update button {
  padding: 6px 14px;
  border-radius: 8px;
  border: 1px solid var(--panel-border);
  background: transparent;
  color: var(--text);
  cursor: pointer;
  white-space: nowrap;
}
.update button.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-text);
}
.update button:disabled {
  opacity: 0.5;
  cursor: default;
}
.links {
  display: flex;
  gap: var(--unit-l);
}
.muted-link {
  color: var(--text-muted) !important;
}
.link {
  background: none;
  border: 0;
  padding: 0;
  color: var(--accent);
  cursor: pointer;
}
</style>
