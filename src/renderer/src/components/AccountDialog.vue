<template>
  <Modal :title="editing ? 'Edytuj konto' : 'Dodaj konto'" @close="$emit('close')">
    <div v-if="!editing" class="providers">
      <button
        v-for="p in PROVIDERS"
        :key="p.id"
        class="provider"
        :class="{ selected: form.provider === p.id }"
        @click="pickProvider(p.id)"
      >
        <span class="dot" :style="{ background: p.color }"></span>
        {{ p.label }}
      </button>
    </div>

    <label class="field">
      <span>Nazwa na zakładce</span>
      <input ref="nameInput" v-model="form.name" type="text" maxlength="40" :placeholder="namePlaceholder" />
    </label>

    <label v-if="form.provider === 'custom' || editing" class="field">
      <span>Adres strony poczty</span>
      <input v-model="form.url" type="url" placeholder="https://poczta.example.com" />
      <small v-if="form.provider === 'custom'">Strona, na której logujesz się do poczty w przeglądarce (np. webmail Twojego hostingu).</small>
    </label>
    <p v-if="form.provider === 'gmail' && !editing" class="hint">
      Każde konto Gmail dodajesz osobno. Po dodaniu zalogujesz się w zakładce, a Mailowo zapamięta logowanie.
    </p>

    <div class="field">
      <span>Ikonka</span>
      <div class="icon-row">
        <AccountAvatar :account="preview" :size="48" />
        <div class="colors">
          <button
            v-for="c in COLORS"
            :key="c"
            class="swatch"
            :class="{ selected: !form.icon && form.color === c }"
            :style="{ background: c }"
            :aria-label="`Kolor ${c}`"
            @click="pickColor(c)"
          ></button>
        </div>
      </div>
      <div class="icon-actions">
        <button class="btn" @click="fileInput?.click()">Wybierz obrazek…</button>
        <button v-if="form.icon" class="btn" @click="form.icon = null">Usuń obrazek</button>
        <input ref="fileInput" type="file" accept="image/*" hidden @change="onFile" />
      </div>
      <small>Bez obrazka zakładka pokazuje awatar konta (Gmail) albo inicjały w wybranym kolorze.</small>
    </div>

    <label class="check">
      <input v-model="form.notify" type="checkbox" />
      Powiadomienia o nowych wiadomościach z tego konta
    </label>

    <p v-if="error" class="error">{{ error }}</p>

    <template #footer>
      <button class="btn" @click="$emit('close')">Anuluj</button>
      <button class="btn primary" @click="submit">{{ editing ? 'Zapisz' : 'Dodaj konto' }}</button>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import Modal from './Modal.vue'
import AccountAvatar from './AccountAvatar.vue'
import { COLORS, PROVIDERS, provider } from '@root/src/shared/providers'
import type { Account, AccountInput, ProviderId } from '@root/src/shared/types'

const props = defineProps<{ account?: Account | null }>()
const emit = defineEmits<{ close: []; save: [input: AccountInput] }>()

const editing = computed(() => !!props.account)
const nameInput = ref<HTMLInputElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const error = ref('')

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

const namePlaceholder = computed(() => (form.provider === 'gmail' ? 'np. Prywatny, Praca, Firma' : provider(form.provider).label))
const preview = computed(() => ({
  name: form.name || provider(form.provider).label,
  color: form.color,
  icon: form.icon,
  avatar: props.account?.avatar ?? null,
}))

function pickProvider(id: ProviderId): void {
  form.provider = id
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
      error.value = 'Podaj adres strony poczty.'
      return
    }
    if (url) {
      try {
        new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`)
      } catch {
        error.value = 'To nie wygląda na poprawny adres strony.'
        return
      }
    }
  }
  emit('save', { ...form, name: form.name.trim() || provider(form.provider).label })
}

onMounted(() => nameInput.value?.focus())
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
.provider:hover {
  background: var(--hover);
}
.provider.selected {
  border-color: var(--accent);
  background: var(--active);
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
.swatch.selected {
  border-color: var(--text);
}
.icon-actions {
  display: flex;
  gap: var(--unit-s);
  margin-top: 4px;
}
.error {
  color: var(--accent);
  margin: 0;
}
</style>
