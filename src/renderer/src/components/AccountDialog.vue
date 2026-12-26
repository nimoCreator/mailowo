<template>
  <Modal :title="editing ? t('account.edit') : t('account.add')" @close="$emit('close')">
    <div v-if="!editing" class="providers">
      <button
        v-for="p in PROVIDERS"
        :key="p.id"
        class="provider"
        :class="{ selected: form.provider === p.id }"
        @click="pickProvider(p.id)"
      >
        <span class="dot" :style="{ background: p.color }"></span>
        {{ t(`provider.${p.id}`) }}
      </button>
    </div>

    <label class="field">
      <span>{{ t('account.name') }}</span>
      <input ref="nameInput" v-model="form.name" type="text" maxlength="40" :placeholder="namePlaceholder" />
    </label>

    <label v-if="form.provider === 'custom' || editing" class="field">
      <span>{{ t('account.url') }}</span>
      <input v-model="form.url" type="url" placeholder="https://poczta.example.com" />
      <small v-if="form.provider === 'custom'">{{ t('account.urlHint') }}</small>
    </label>
    <p v-if="form.provider === 'gmail' && !editing" class="hint">
      {{ t('account.gmailHint') }}
    </p>

    <div class="field">
      <span>{{ t('account.icon') }}</span>
      <div class="icon-row">
        <AccountAvatar :account="preview" :size="48" />
        <div class="colors">
          <button
            v-for="c in COLORS"
            :key="c"
            class="swatch"
            :class="{ selected: !form.icon && form.color === c }"
            :style="{ background: c }"
            :aria-label="t('account.color', { c })"
            @click="pickColor(c)"
          ></button>
        </div>
      </div>
      <div class="icon-actions">
        <button class="btn" @click="fileInput?.click()">{{ t('account.pickImage') }}</button>
        <button v-if="form.icon" class="btn" @click="form.icon = null">{{ t('account.removeImage') }}</button>
        <input ref="fileInput" type="file" accept="image/*" hidden @change="onFile" />
      </div>
      <small>{{ t('account.iconHint') }}</small>
    </div>

    <label class="check">
      <input v-model="form.notify" type="checkbox" />
      {{ t('account.notify') }}
    </label>

    <details v-if="form.provider === 'custom'" class="imap" :open="webOn" @toggle="onWebToggle">
      <summary>
        <span class="chev">›</span> 🔑 {{ t('weblogin.title') }}
        <span v-if="webSaved" class="pill">✓</span>
      </summary>
      <p class="hint">{{ t('weblogin.about') }}</p>
      <label class="field">
        <span>{{ t('weblogin.user') }}</span>
        <input v-model="web.user" type="text" autocomplete="off" placeholder="name@example.com" />
      </label>
      <label class="field">
        <span>{{ t('weblogin.password') }}</span>
        <input v-model="web.password" type="password" autocomplete="new-password" :placeholder="webSaved ? t('imap.passwordSaved') : ''" />
      </label>
      <label class="check">
        <input v-model="web.auto" type="checkbox" />
        {{ t('weblogin.auto') }}
      </label>
      <div v-if="webSaved" class="imap-actions">
        <button class="btn small danger" @click="removeWeb">{{ t('weblogin.remove') }}</button>
      </div>
    </details>

    <details class="imap" :open="imapOn" @toggle="onImapToggle">
      <summary>
        <span class="chev">›</span> 🤖 {{ t('imap.title') }}
        <span v-if="props.account?.imap" class="pill">IMAP ✓</span>
      </summary>
      <p class="hint">{{ t('imap.about') }}</p>
      <div class="imap-grid">
        <label class="field host">
          <span>{{ t('imap.host') }}</span>
          <input v-model="imap.host" type="text" placeholder="imap.example.com" />
        </label>
        <label class="field">
          <span>{{ t('imap.port') }}</span>
          <input v-model.number="imap.port" type="number" min="1" max="65535" />
        </label>
      </div>
      <label class="field">
        <span>{{ t('imap.user') }}</span>
        <input v-model="imap.user" type="text" autocomplete="off" placeholder="name@example.com" />
      </label>
      <label class="field">
        <span>{{ t('imap.password') }}</span>
        <input v-model="imapPassword" type="password" autocomplete="new-password" :placeholder="hasSavedPassword ? t('imap.passwordSaved') : ''" />
        <small v-if="form.provider === 'gmail'">
          {{ t('imap.gmailHint') }}
          <a href="https://myaccount.google.com/apppasswords" target="_blank">{{ t('imap.gmailLink') }} ↗</a>
        </small>
        <small v-else-if="form.provider.startsWith('outlook')">{{ t('imap.outlookHint') }}</small>
      </label>
      <div class="imap-actions">
        <button class="btn small" :disabled="testing" @click="testConnection">{{ testing ? t('imap.testing') : t('imap.test') }}</button>
        <button v-if="props.account?.imap" class="btn small danger" @click="removeImap">{{ t('imap.remove') }}</button>
        <span v-if="testResult" class="test" :class="{ good: testResult.ok }">{{ testText }}</span>
      </div>
    </details>

    <p v-if="error" class="error">{{ error }}</p>

    <template #footer>
      <button class="btn" @click="$emit('close')">{{ t('common.cancel') }}</button>
      <button class="btn primary" @click="submit">{{ editing ? t('common.save') : t('account.add') }}</button>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import Modal from './Modal.vue'
import AccountAvatar from './AccountAvatar.vue'
import { t } from '@/i18n'
import { COLORS, PROVIDERS, provider } from '@root/src/shared/providers'
import type { Account, AccountInput, ImapConfig, ImapTestResult, ProviderId } from '@root/src/shared/types'

const props = defineProps<{ account?: Account | null }>()
const emit = defineEmits<{ close: []; save: [input: AccountInput] }>()

const editing = computed(() => !!props.account)
const providerLabel = (id: ProviderId): string => t(`provider.${id}`)
const nameInput = ref<HTMLInputElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const error = ref('')

const IMAP_HOSTS: Record<ProviderId, string> = {
  gmail: 'imap.gmail.com',
  'outlook-work': 'outlook.office365.com',
  'outlook-personal': 'outlook.office365.com',
  custom: '',
}
const imapOn = ref(!!props.account?.imap)
const imapRemoved = ref(false)
const imap = reactive<ImapConfig>(
  props.account?.imap ? { ...props.account.imap } : { host: IMAP_HOSTS[props.account?.provider ?? 'gmail'], port: 993, secure: true, user: '' },
)
const imapPassword = ref('')
const hasSavedPassword = ref(false)
const testing = ref(false)
const testResult = ref<ImapTestResult | null>(null)
const testText = computed(() => {
  const r = testResult.value
  if (!r) return ''
  return r.ok ? t('imap.ok', { boxes: r.mailboxes, unseen: r.unseen }) : t('imap.fail', { error: r.error })
})

const webOn = ref(false)
const webSaved = ref(false)
const webRemoved = ref(false)
const webInitial = { user: '', auto: true }
const web = reactive({ user: '', password: '', auto: true })

function onWebToggle(e: Event): void {
  webOn.value = (e.target as HTMLDetailsElement).open
}

function removeWeb(): void {
  webRemoved.value = true
  webSaved.value = false
  web.user = ''
  web.password = ''
}

function onImapToggle(e: Event): void {
  imapOn.value = (e.target as HTMLDetailsElement).open
}

function imapFilled(): boolean {
  return !!imap.host.trim() && !!imap.user.trim() && (!!imapPassword.value || hasSavedPassword.value)
}

async function testConnection(): Promise<void> {
  if (!imapFilled()) {
    testResult.value = { ok: false, error: t('imap.errFields') }
    return
  }
  testing.value = true
  testResult.value = null
  try {
    testResult.value = await window.mailowo.testImap({ ...imap, port: Number(imap.port) || 993, secure: Number(imap.port) !== 143 }, imapPassword.value, props.account?.id ?? null)
  } finally {
    testing.value = false
  }
}

function removeImap(): void {
  imapRemoved.value = true
  imap.user = ''
  imapPassword.value = ''
  hasSavedPassword.value = false
  imapOn.value = false
  testResult.value = null
}

const form = reactive<AccountInput>(
  props.account
    ? {
        provider: props.account.provider,
        name: props.account.name,
        url: props.account.url,
        color: props.account.color,
        icon: props.account.icon,
        notify: props.account.notify,
      }
    : { provider: 'gmail', name: '', url: '', color: provider('gmail').color, icon: null, notify: true },
)

const namePlaceholder = computed(() => (form.provider === 'gmail' ? t('account.namePlaceholder') : providerLabel(form.provider)))
const preview = computed(() => ({
  name: form.name || providerLabel(form.provider),
  color: form.color,
  icon: form.icon,
  avatar: props.account?.avatar ?? null,
}))

function pickProvider(id: ProviderId): void {
  form.provider = id
  if (!props.account?.imap) imap.host = IMAP_HOSTS[id]
  if (!form.icon) form.color = provider(id).color
  error.value = ''
  void nextTick(() => nameInput.value?.focus())
}

function pickColor(c: string): void {
  form.color = c
  form.icon = null
}

function onFile(e: Event): void {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = c.height = 96
      const ctx = c.getContext('2d')!
      const s = Math.min(img.width, img.height)
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 96, 96)
      form.icon = c.toDataURL('image/png')
    }
    img.src = String(reader.result)
  }
  reader.readAsDataURL(file)
  ;(e.target as HTMLInputElement).value = ''
}

function submit(): void {
  if (form.provider === 'custom' || editing.value) {
    const url = form.url.trim()
    if (form.provider === 'custom' && !url) {
      error.value = t('account.errUrl')
      return
    }
    if (url) {
      try {
        new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`)
      } catch {
        error.value = t('account.errBadUrl')
        return
      }
    }
  }
  const out: AccountInput = { ...form, name: form.name.trim() || providerLabel(form.provider) }
  const touched = !!imap.user.trim() || !!imapPassword.value
  if (imapOn.value && touched) {
    if (!imapFilled()) {
      error.value = t('imap.errFields')
      return
    }
    out.imap = { host: imap.host.trim(), port: Number(imap.port) || 993, secure: Number(imap.port) !== 143, user: imap.user.trim() }
    if (imapPassword.value) out.imapPassword = imapPassword.value
  } else if (imapRemoved.value) {
    out.imap = null
  }
  if (form.provider === 'custom') {
    const changed = !!web.password || (webSaved.value && (web.user.trim() !== webInitial.user || web.auto !== webInitial.auto))
    if (changed) {
      if (!web.password && !webSaved.value) {
        error.value = t('weblogin.errFields')
        return
      }
      out.webLogin = { user: web.user.trim(), auto: web.auto, ...(web.password ? { password: web.password } : {}) }
    } else if (webRemoved.value) {
      out.webLogin = null
    }
  }
  emit('save', out)
}

onMounted(async () => {
  nameInput.value?.focus()
  if (props.account) hasSavedPassword.value = await window.mailowo.hasImapPassword(props.account.id)
  if (props.account?.provider === 'custom') {
    const w = await window.mailowo.getWebLogin(props.account.id)
    if (w) {
      webSaved.value = true
      webOn.value = true
      web.user = webInitial.user = w.user
      web.auto = webInitial.auto = w.auto
    }
  }
})
</script>

<style scoped>
.providers {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--unit-s);
  margin-bottom: var(--unit-l);
}
.provider {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  border-radius: 10px;
  border: 1px solid var(--panel-border);
  background: transparent;
  color: var(--text);
  cursor: pointer;
  text-align: left;
  font: inherit;
}
.provider {
  transition:
    background-color var(--t-hover),
    border-color var(--t-hover),
    transform var(--t-active);
}
.provider:hover {
  background: var(--hover);
}
.provider:active {
  transform: scale(0.98);
}
.provider.selected {
  border-color: var(--accent);
  background: var(--accent-soft);
  box-shadow: 0 0 0 1px var(--accent);
}
.dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}
.hint {
  color: var(--text-muted);
  font-size: 12.5px;
  margin: -6px 0 var(--unit-m);
  line-height: 1.5;
}
.icon-row {
  display: flex;
  align-items: center;
  gap: var(--unit-m);
}
.colors {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.swatch {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 2px solid transparent;
  cursor: pointer;
}
.swatch {
  transition: transform var(--t-hover) var(--ease-pop);
}
.swatch:hover {
  transform: scale(1.15);
}
.swatch.selected {
  border-color: var(--text);
  transform: scale(1.15);
}
.icon-actions {
  display: flex;
  gap: var(--unit-s);
  margin-top: 4px;
}
.imap {
  margin-top: var(--unit-m);
  border: 1px solid var(--panel-border);
  border-radius: var(--radius-s);
  padding: 10px 14px;
}
.imap[open] {
  padding-bottom: 14px;
}
.imap summary {
  cursor: pointer;
  font-weight: 700;
  list-style: none;
  display: flex;
  align-items: center;
  gap: 6px;
}
.imap summary::-webkit-details-marker {
  display: none;
}
.chev {
  display: inline-block;
  font-size: 18px;
  line-height: 1;
  transition: transform var(--t-hover);
}
.imap[open] .chev {
  transform: rotate(90deg);
}
.imap .hint {
  margin: 8px 0 12px;
}
.pill {
  margin-left: auto;
  font-size: 11px;
  padding: 2px 8px;
  border-radius: var(--pill);
  background: var(--accent-soft);
  color: var(--accent);
}
.imap-grid {
  display: grid;
  grid-template-columns: 1fr 90px;
  gap: var(--unit-s);
}
.imap-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.btn.small {
  padding: 5px 12px;
  font-size: 12.5px;
}
.test {
  font-size: 12.5px;
  color: var(--danger);
  font-weight: 600;
}
.test.good {
  color: #5fb83a;
}
.field small a {
  color: var(--accent);
}
.error {
  color: var(--danger);
  margin: 0;
}
</style>
