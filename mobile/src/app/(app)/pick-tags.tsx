import { useQuery } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { View } from 'react-native'
import { StyleSheet, useUnistyles } from 'react-native-unistyles'

import { Icon } from '@/components/icon'
import { PickerCreateRow, PickerList, PickerRow } from '@/components/picker'
import { SearchField } from '@/components/search-field'
import { SheetHeader } from '@/components/sheet-header'
import { TagDot } from '@/components/tag-chip'
import { useSaveTag } from '@/lib/api/mutations'
import { tagsQuery, tagTree } from '@/lib/api/queries'
import { useSession } from '@/lib/auth/session'
import { useSheetRequest } from '@/lib/use-sheets'
import { TAG_COLORS } from '@/lib/tag-colors'

export default function PickTagsSheet() {
  const router = useRouter()
  const { theme } = useUnistyles()
  const { api } = useSession()
  const request = useSheetRequest('tags')
  const tags = useQuery(tagsQuery(api))
  const saveTag = useSaveTag()
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(() => new Set(request?.selectedIds ?? []))

  // Commit when the sheet goes away, however it's dismissed (Done, swipe, back).
  const latest = useRef(selected)
  useEffect(() => {
    latest.current = selected
  }, [selected])
  useEffect(() => {
    const initial = [...(request?.selectedIds ?? [])].sort().join()
    return () => {
      const ids = [...latest.current]
      if ([...ids].sort().join() !== initial) request?.onChange(ids)
    }
  }, [request])

  // Sub-tags sit indented under their parent; while searching the list is
  // flat, so each match shows its path instead.
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return tagTree(tags.data ?? [])
      .filter((n) => !q || (n.tag.name ?? '').toLowerCase().includes(q))
      .map((n) => ({ ...n.tag, depth: n.depth, path: n.trail.map((t) => t.name).join(' › ') }))
  }, [tags.data, search])

  const toggle = (id: string) => {
    Haptics.selectionAsync()
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const query = search.trim()
  const canCreate = !!query && !(tags.data ?? []).some((t) => t.name?.toLowerCase() === query.toLowerCase())

  const createTag = async () => {
    const color = TAG_COLORS[(tags.data?.length ?? 0) % TAG_COLORS.length].value
    const tag = await saveTag.mutateAsync({ name: query, color })
    setSearch('')
    if (tag.id) toggle(tag.id)
  }

  if (!request) return null

  return (
    <View style={styles.root}>
      <SheetHeader title="Tags" right={{ label: 'Done', primary: true, onPress: () => router.back() }} />
      <SearchField
        placeholder="Search or create a tag"
        value={search}
        onChangeText={setSearch}
        onSubmitEditing={() => (canCreate ? createTag() : undefined)}
      />
      <PickerList
        loading={tags.isPending}
        data={rows}
        keyExtractor={(t) => t.id!}
        extraData={selected}
        ListHeaderComponent={
          canCreate ? (
            <PickerCreateRow noun="tag" query={query} pending={saveTag.isPending} onPress={createTag} />
          ) : null
        }
        renderItem={({ item }) => {
          const on = selected.has(item.id!)
          return (
            <PickerRow
              name={item.name ?? ''}
              depth={query ? 0 : item.depth}
              path={query ? item.path : undefined}
              leading={<TagDot color={item.color} size={10} />}
              trailing={
                <View style={styles.check(on)}>
                  {on ? (
                    <Icon name={{ ios: 'checkmark', android: 'check' }} size={14} color={theme.colors.onPrimary} />
                  ) : null}
                </View>
              }
              onPress={() => toggle(item.id!)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={item.path ? `${item.name}, in ${item.path}` : (item.name ?? '')}
            />
          )
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  check: (on: boolean) => ({
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: on ? 0 : 1.5,
    borderColor: theme.colors.border,
    backgroundColor: on ? theme.colors.primary : 'transparent',
  }),
}))
