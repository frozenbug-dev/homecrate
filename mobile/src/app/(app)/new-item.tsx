import { useLocalSearchParams, useRouter } from 'expo-router'

import { NewItemForm, type NewItemPrefill } from '@/components/new-item-form'

/** Quick add for items and places, as its own sheet (the scanner grows its result sheet into the same form). */
export default function NewItemSheet() {
  const params = useLocalSearchParams<{ [K in keyof NewItemPrefill]: NewItemPrefill[K] }>()
  const router = useRouter()
  return <NewItemForm prefill={params} onClose={() => router.back()} onAdded={() => router.back()} />
}
