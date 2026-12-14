<template>
  <div class="avatar" :style="{ width: size + 'px', height: size + 'px', background: showImage ? 'transparent' : account.color }">
    <img v-if="showImage" :src="image!" alt="" @error="failed = true" />
    <span v-else :style="{ fontSize: size * 0.4 + 'px' }">{{ initials }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Account } from '@root/src/shared/types'

const props = withDefaults(defineProps<{ account: Pick<Account, 'name' | 'color' | 'icon' | 'avatar'>; size?: number }>(), {
  size: 44,
})

const failed = ref(false)
const image = computed(() => props.account.icon || props.account.avatar || null)
watch(image, () => (failed.value = false))
const showImage = computed(() => !!image.value && !failed.value)

const initials = computed(() => {
  const words = props.account.name.trim().split(/[\s@._-]+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[1][0]).toUpperCase()
})
</script>

<style scoped>
.avatar {
  border-radius: 12px;
  display: grid;
  place-items: center;
  overflow: hidden;
  color: #fff;
  font-weight: 700;
  flex-shrink: 0;
  user-select: none;
}
img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
