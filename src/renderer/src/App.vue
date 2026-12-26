<template>
  <div class="layout">
    <Sidebar
      :accounts="state.accounts"
      :active-id="state.activeId"
      :unread="state.unread"
      :theme="state.resolvedTheme"
      :status="state.status"
      :failed="state.failed"
      :refreshing="state.refreshing"
      @select="select"
      @menu="(id) => window.mailowo.showAccountMenu(id)"
      @add="dialog = { kind: 'account', account: null }"
      @settings="dialog = { kind: 'settings' }"
      @toggle-theme="toggleTheme"
      @refresh="window.mailowo.refreshAll()"
      @reorder="(ids) => window.mailowo.reorderAccounts(ids)"
    />

    <main class="content">
      <div v-if="state.accounts.length === 0" class="lang-corner">
        <LanguageSwitch :language="state.settings.language" compact @change="(l) => window.mailowo.updateSettings({ language: l })" />
      </div>
      <section v-if="state.accounts.length === 0" class="welcome">
        <div class="glow g1"></div>
        <div class="glow g2"></div>
        <div class="logo">
          <svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true">
            <rect x="6" y="11" width="36" height="26" rx="6" fill="none" stroke="currentColor" stroke-width="3.5" />
            <path d="M8 14l16 12 16-12" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round" />
          </svg>
          <span class="logo-badge">3</span>
        </div>
        <h1>{{ t('welcome.title') }}</h1>
        <p>{{ t('welcome.text') }}</p>
        <ul class="features">
          <li style="--d: 0.1s"><span>🔔</span>{{ t('welcome.f1') }}</li>
          <li style="--d: 0.2s"><span>✉️</span>{{ t('welcome.f2') }}</li>
          <li style="--d: 0.3s"><span>🌙</span>{{ t('welcome.f3') }}</li>
        </ul>
        <button class="btn primary big" @click="dialog = { kind: 'account', account: null }">+ {{ t('welcome.add') }}</button>
      </section>
      <section v-else-if="active" class="placeholder">
        <div class="spinner-wrap" :class="{ spinning: state.status[active.id] === 'loading' }">
          <AccountAvatar :account="active" :size="56" />
        </div>
        <p>{{ state.status[active.id] === 'loading' ? t('loading', { name: active.name }) : active.name }}</p>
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
import LanguageSwitch from '@/components/LanguageSwitch.vue'
import { lang, t } from '@/i18n'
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
  failed: [],
  refreshing: false,
  resolvedTheme: 'dark',
})
const dialog = ref<Dialog>(null)
const info = ref<AppInfo | null>(null)
const offs: Array<() => void> = []

const active = computed(() => state.accounts.find((a) => a.id === state.activeId) ?? null)
const total = computed(() => Object.values(state.unread).reduce<number>((s, n) => s + (n ?? 0), 0))

function apply(s: UiState): void {
  Object.assign(state, s)
  lang.value = s.settings.language
  document.documentElement.lang = s.settings.language
  document.documentElement.dataset.theme = s.resolvedTheme
}

function toggleTheme(): void {
  void window.mailowo.updateSettings({ theme: state.resolvedTheme === 'dark' ? 'light' : 'dark' })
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
  position: relative;
  isolation: isolate;
  max-width: 460px;
  text-align: center;
  animation: pop-in 0.5s var(--ease-pop) both;
}
.glow {
  position: absolute;
  width: 320px;
  height: 320px;
  border-radius: 50%;
  filter: blur(80px);
  opacity: 0.35;
  z-index: -1;
  animation: drift 12s ease-in-out infinite alternate;
}
.g1 {
  background: var(--accent);
  top: -140px;
  left: -160px;
}
.g2 {
  background: #652cb3;
  bottom: -160px;
  right: -160px;
  animation-delay: -6s;
}
@keyframes drift {
  to {
    transform: translate(60px, 40px) scale(1.15);
  }
}
.lang-corner {
  position: absolute;
  z-index: 1;
  top: 16px;
  right: 16px;
}
.logo {
  position: relative;
  width: 76px;
  height: 76px;
  margin: 0 auto var(--unit-l);
  border-radius: 24px;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, var(--accent-light), var(--accent-dark));
  color: #fff;
  box-shadow: 0 12px 40px rgb(0 170 255 / 0.35);
  animation: float 4s ease-in-out infinite;
}
.logo-badge {
  position: absolute;
  top: -8px;
  right: -8px;
  min-width: 26px;
  height: 26px;
  border-radius: 13px;
  background: var(--badge);
  color: #fff;
  font-weight: 800;
  font-size: 14px;
  line-height: 26px;
  border: 3px solid var(--bg);
  box-sizing: content-box;
  animation: badge-pop 0.6s 0.4s var(--ease-pop) both;
}
@keyframes float {
  50% {
    transform: translateY(-6px);
  }
}
@keyframes badge-pop {
  from {
    transform: scale(0);
  }
}
.welcome h1 {
  margin: 0 0 var(--unit-s);
  font-size: 26px;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.welcome p {
  color: var(--text-muted);
  line-height: 1.55;
  margin: 0 0 var(--unit-l);
}
.features {
  list-style: none;
  padding: 0;
  margin: 0 0 var(--unit-l);
  display: grid;
  gap: 8px;
  text-align: left;
}
.features li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-radius: var(--radius-s);
  background: var(--panel);
  border: 1px solid var(--panel-border);
  animation: pop-in 0.45s var(--d) var(--ease-pop) both;
}
.features span {
  font-size: 18px;
}
.big {
  padding: 12px 28px;
  font-size: 15px;
}
.spinner-wrap {
  position: relative;
  padding: 6px;
  border-radius: 50%;
}
.spinner-wrap.spinning::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 3px solid transparent;
  border-top-color: var(--accent);
  animation: spin 0.9s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
.placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--unit-s);
  color: var(--text-muted);
}
</style>
