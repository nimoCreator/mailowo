import { ref } from 'vue'
import { translate, type Language, type MessageKey } from '@root/src/shared/i18n'

/** Bieżący język interfejsu (ustawiany ze stanu aplikacji). */
export const lang = ref<Language>('pl')

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  return translate(lang.value, key, params)
}
