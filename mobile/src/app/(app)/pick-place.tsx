import { useQuery } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { StyleSheet } from 'react-native-unistyles'

import { Icon, icons } from '@/components/icon'
import { PickerCreateRow, PickerList, PickerRow } from '@/components/picker'
import { SearchField } from '@/components/search-field'
import { SheetHeader } from '@/components/sheet-header'
import { useCreateEntity } from '@/lib/api/mutations'
import { entityTypesQuery, findInTree, flattenTree, placesTreeQuery, subtreeIds } from '@/lib/api/queries'
import { useSession } from '@/lib/auth/session'
import { useSheetRequest } from '@/lib/use-sheets'

const TOP_LEVEL = '__top__'

export default function PickPlaceSheet() {
  const router = useRouter()
  const { api } = useSession()
  const request = useSheetRequest('place')
  const tree = useQuery(placesTreeQuery(api))
  const types = useQuery(entityTypesQuery(api))
  const create = useCreateEntity()
  const [search, setSearch] = useState('')

  // The React Compiler memoizes this; no useMemo needed.
  const rows = (() => {
    const data = tree.data ?? []
    const excluded = new Set<string>()
    if (request?.excludeId) {
      const found = findInTree(data, request.excludeId)
      if (found) subtreeIds(found.node).forEach((id) => excluded.add(id))
    }
    const q = search.trim().toLowerCase()
    const places = flattenTree(data).filter((p) => !excluded.has(p.id))
    const filtered = q ? places.filter((p) => p.name.toLowerCase().includes(q)) : places
    const top = request?.allowTopLevel && !q ? [{ id: TOP_LEVEL, name: 'Top level', depth: 0, path: '' }] : []
    return [...top, ...filtered]
  })()

  const select = (id: string | null, name: string) => {
    Haptics.selectionAsync()
    request?.onSelect({ id, name })
    router.back()
  }

  const query = search.trim()
  const canCreate = !!query && !rows.some((r) => r.name.toLowerCase() === query.toLowerCase())

  const createPlace = async () => {
    const locationType = types.data?.find((t) => t.isLocation)
    const place = await create.mutateAsync({ name: query, entityTypeId: locationType?.id })
    select(place.id!, place.name ?? query)
  }

  if (!request) return null

  return (
    <View style={styles.root}>
      <SheetHeader title={request.title ?? 'Move to'} left={{ label: 'Cancel', onPress: () => router.back() }} />
      <SearchField placeholder="Search places" value={search} onChangeText={setSearch} autoFocus={false} />
      <PickerList
        loading={tree.isPending}
        data={rows}
        keyExtractor={(r) => r.id}
        ListFooterComponent={
          canCreate ? (
            <PickerCreateRow noun="place" query={query} pending={create.isPending} onPress={createPlace} />
          ) : null
        }
        renderItem={({ item }) => {
          const top = item.id === TOP_LEVEL
          const selected = top ? request.selectedId === null : item.id === request.selectedId
          return (
            <PickerRow
              name={item.name}
              depth={search ? 0 : item.depth}
              path={search && item.depth > 0 ? item.path : undefined}
              leading={<Icon name={top ? { ios: 'house', android: 'home' } : icons.placeFolder} size={18} />}
              selected={selected}
              onPress={() => select(top ? null : item.id, item.name)}
              accessibilityLabel={item.path || item.name}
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
}))
