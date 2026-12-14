<template>
  <div class="segmented" role="radiogroup" :aria-label="t('settings.language')">
    <button
      v-for="l in LANGS"
      :key="l.id"
      type="button"
      role="radio"
      :aria-checked="language === l.id"
      :class="{ active: language === l.id }"
      :title="l.label"
      @click="$emit('change', l.id)"
    >
      <component :is="l.flag" />
      <span v-if="!compact">{{ l.label }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import FlagPL from './icons/FlagPL.vue'
import FlagEN from './icons/FlagEN.vue'
import { t } from '@/i18n'
import type { Language } from '@root/src/shared/types'

defineProps<{ language: Language; compact?: boolean }>()
defineEmits<{ change: [language: Language] }>()

const LANGS = [
  { id: 'pl' as const, label: 'Polski', flag: FlagPL },
  { id: 'en' as const, label: 'English', flag: FlagEN },
]
</script>

<style scoped>
.segmented button {
  padding: 6px 12px;
}
:deep(.flag) {
  border-radius: 50%;
  box-shadow: 0 0 0 1px rgb(0 0 0 / 0.15);
  flex-shrink: 0;
}
</style>
