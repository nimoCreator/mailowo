<template>
  <div class="layout">
    <Sidebar
      :accounts="state.accounts"
      :active-id="state.activeId"
      :unread="state.unread"
      :status="state.status"
      @select="select"
      @menu="(id) => window.mailowo.showAccountMenu(id)"
      @add="dialog = { kind: 'account', account: null }"
      @settings="dialog = { kind: 'settings' }"
      @reorder="(ids) => window.mailowo.reorderAccounts(ids)"
    />

    <main class="content">
      <section v-if="state.accounts.length === 0" class="welcome">
        <div class="logo">M</div>
        <h1>Witaj w Mailowo</h1>
        <p>Wszystkie skrzynki pocztowe w jednym oknie. Dodaj pierwsze konto: Gmail, Outlook albo dowolną pocztę przez WWW.</p>
        <button class="btn primary big" @click="dialog = { kind: 'account', account: null }">Dodaj konto</button>
      </section>
      <section v-else-if="active" class="placeholder">
        <AccountAvatar :account="active" :size="56" />
        <p>{{ state.status[active.id] === 'loading' ? `Wczytywanie: ${active.name}…` : active.name }}</p>
      </section>
    </main>

    <AccountDialog
      v-if="dialog?.kind === 'account'"
      :account="dialog.account"
      @close="dialog = null"
      @save="saveAccount"
    />
    <SettingsDialog
      v-if="dialog?.kind === 'settings'"
      :settings="state.settings"
      @close="dialog = null"
      @whats-new="dialog = { kind: 'whatsNew' }"
    />
    <WhatsNew v-if="dialog?.kind === 'whatsNew'" :entries="changelog" @close="closeWhatsNew" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import Sidebar from '@/components/Sidebar.vue'
import AccountAvatar from '@/components/AccountAvatar.vue'
import AccountDialog from '@/components/AccountDialog.vue'
import SettingsDialog from '@/components/SettingsDialog.vue'
import WhatsNew from '@/components/WhatsNew.vue'
import { changelog } from '@/changelog'
import { overlayImage, trayImage } from '@/badge'
import { DEFAULT_SETTINGS } from '@root/src/shared/defaults'
import type { Account, AccountInput, AppInfo, UiState } from '@root/src/shared/types'

type Dialog = { kind: 'account'; account: Account | null } | { kind: 'settings' } | { kind: 'whatsNew' } | null

const window = globalThis.window
const state = reactive<UiState>({
  accounts: [],
  settings: DEFAULT_SETTINGS,
  activeId: null,
  unread: {},
  status: {},
  resolvedTheme: 'dark',
})
const dialog = ref<Dialog>(null)
const info = ref<AppInfo | null>(null)
const offs: Array<() => void> = []

const active = computed(() => state.accounts.find((a) => a.id === state.activeId) ?? null)
const total = computed(() => Object.values(state.unread).reduce<number>((s, n) => s + (n ?? 0), 0))

function apply(s: UiState): void {
  Object.assign(state, s)
  document.documentElement.dataset.theme = s.resolvedTheme
}

function select(id: string): void {
  void window.mailowo.selectAccount(id)
}

async function saveAccount(input: AccountInput): Promise<void> {
  const d = dialog.value
  dialog.value = null
  if (d?.kind === 'account' && d.account) await window.mailowo.updateAccount(d.account.id, input)
  else await window.mailowo.addAccount(input)
}

async function closeWhatsNew(): Promise<void> {
  dialog.value = null
  if (info.value) await window.mailowo.markVersionSeen(info.value.version)
}

// Gdy otwarte jest okno dialogowe, strony poczty trzeba schować (inaczej by je przykryły).
watch(dialog, (d) => void window.mailowo.setOverlay(d !== null))

// Bąbelek na pasku zadań i ikona w zasobniku.
let lastBadge = -1
watch(total, async (n) => {
  if (n === lastBadge) return
  lastBadge = n
  await window.mailowo.setBadge(n, n > 0 ? overlayImage(n) : null, await trayImage(n))
  document.title = n > 0 ? `(${n}) Mailowo` : 'Mailowo'
})

onMounted(async () => {
  offs.push(window.mailowo.onState(apply))
  offs.push(
    window.mailowo.onEditAccount((id) => {
      const a = state.accounts.find((x) => x.id === id)
      if (a) dialog.value = { kind: 'account', account: a }
    }),
  )
  apply(await window.mailowo.getState())
  info.value = await window.mailowo.getInfo()
  if (info.value.lastSeenVersion === null) await window.mailowo.markVersionSeen(info.value.version)
  else if (info.value.lastSeenVersion !== info.value.version) dialog.value = { kind: 'whatsNew' }
})

onUnmounted(() => offs.forEach((off) => off()))
</script>

<style scoped>
.layout {
  display: grid;
  grid-template-columns: 76px 1fr;
  height: 100%;
}
.content {
  position: relative;
  display: grid;
  place-items: center;
  padding: var(--unit-l);
  overflow: hidden;
}
.welcome {
  max-width: 440px;
  text-align: center;
}
.welcome .logo {
  width: 64px;
  height: 64px;
  margin: 0 auto var(--unit-m);
  border-radius: 18px;
  display: grid;
  place-items: center;
  background: var(--accent);
  color: var(--accent-text);
  font-weight: 700;
  font-size: 30px;
}
.welcome h1 {
  margin: 0 0 var(--unit-s);
  font-size: 22px;
}
.welcome p {
  color: var(--text-muted);
  line-height: 1.5;
  margin: 0 0 var(--unit-l);
}
.big {
  padding: 10px 24px;
  font-size: 15px;
}
.placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--unit-s);
  color: var(--text-muted);
}
</style>
