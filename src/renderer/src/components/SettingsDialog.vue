<template>
  <Modal title="Ustawienia" @close="$emit('close')">
    <h3>Wygląd</h3>
    <label class="field">
      <span>Motyw</span>
      <select :value="settings.theme" @change="set({ theme: ($event.target as HTMLSelectElement).value as Theme })">
        <option value="dark">Ciemny</option>
        <option value="light">Jasny</option>
        <option value="system">Jak w Windowsie</option>
      </select>
    </label>

    <h3>Uruchamianie i okno</h3>
    <label class="check">
      <input type="checkbox" :checked="settings.autostart" @change="toggle('autostart', $event)" />
      Uruchamiaj Mailowo razem z Windowsem (w tle, w zasobniku)
    </label>
    <label class="check">
      <input type="checkbox" :checked="settings.closeToTray" @change="toggle('closeToTray', $event)" />
      Krzyżyk chowa okno do zasobnika zamiast zamykać aplikację
    </label>

    <h3>Powiadomienia</h3>
    <label class="check">
      <input type="checkbox" :checked="settings.notifications" @change="toggle('notifications', $event)" />
      Pokazuj powiadomienia o nowych wiadomościach
    </label>

    <h3>Oszczędzanie pamięci</h3>
    <div class="row">
      <label class="field">
        <span>Usypiaj nieużywane zakładki po</span>
        <select :value="settings.sleepAfterMin" @change="setNum('sleepAfterMin', $event)">
          <option :value="0">nigdy</option>
          <option :value="5">5 minutach</option>
          <option :value="10">10 minutach</option>
          <option :value="30">30 minutach</option>
          <option :value="60">1 godzinie</option>
        </select>
      </label>
      <label class="field">
        <span>Sprawdzaj uśpione konta co</span>
        <select :value="settings.checkEveryMin" @change="setNum('checkEveryMin', $event)">
          <option :value="2">2 minuty</option>
          <option :value="5">5 minut</option>
          <option :value="10">10 minut</option>
          <option :value="15">15 minut</option>
        </select>
      </label>
    </div>
    <p class="muted">Uśpiona zakładka nie zajmuje pamięci, a logowanie zostaje. Licznik nowych maili dalej się odświeża.</p>

    <h3>O aplikacji</h3>
    <div class="about">
      <div>
        <strong>Mailowo {{ info?.version }}</strong>
        <div class="muted">{{ updateText }}</div>
      </div>
      <button v-if="update.state === 'ready'" class="btn primary" @click="install">Uruchom ponownie</button>
      <button v-else-if="update.state !== 'dev'" class="btn" :disabled="busy" @click="check">Sprawdź aktualizacje</button>
    </div>
    <div class="links">
      <button class="link" @click="$emit('whatsNew')">Historia zmian</button>
      <button class="link" @click="openLogs">Dziennik błędów</button>
    </div>
  </Modal>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import Modal from './Modal.vue'
import type { AppInfo, Settings, Theme, UpdateStatus } from '@root/src/shared/types'

defineProps<{ settings: Settings }>()
defineEmits<{ close: []; whatsNew: [] }>()

const info = ref<AppInfo | null>(null)
const update = ref<UpdateStatus>({ state: 'idle' })
let off: (() => void) | null = null

const busy = computed(() => update.value.state === 'checking' || update.value.state === 'downloading')
const updateText = computed(() => {
  const s = update.value
  switch (s.state) {
    case 'dev':
      return 'Tryb deweloperski.'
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
      return 'Aktualizacje sprawdzają się automatycznie.'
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
}
</style>
