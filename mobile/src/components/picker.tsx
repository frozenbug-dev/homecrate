import { FlashList, type FlashListProps } from '@shopify/flash-list'
import { ScrollView } from 'react-native-gesture-handler'
import type { ReactNode } from 'react'
import { ActivityIndicator, Text, View, type AccessibilityRole, type AccessibilityState } from 'react-native'
import { StyleSheet, useUnistyles } from 'react-native-unistyles'

import { Icon } from './icon'
import { PressableFeedback } from './pressable-feedback'

/** A picker sheet's list: a spinner while loading, then a keyboard-friendly FlashList (the sheet has a search field). */
export function PickerList<T>({ loading, ...props }: FlashListProps<T> & { loading: boolean }) {
  const { theme } = useUnistyles()
  if (loading) return <ActivityIndicator style={styles.loading} color={theme.colors.textMuted} />
  return (
    <FlashList
      renderScrollComponent={ScrollView}
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      {...props}
    />
  )
}

interface PickerRowProps {
  name: string
  /** Indent level in a tree; pass 0 while searching (the list is flat then). */
  depth?: number
  /** Muted second line, e.g. the item's path while searching. */
  path?: string
  /** Icon or dot, centred in a fixed-width slot so names line up. */
  leading: ReactNode
  /** Defaults to a checkmark when `selected`. */
  trailing?: ReactNode
  /** Highlights the name and, unless `trailing` is given, shows a checkmark. */
  selected?: boolean
  onPress: () => void
  accessibilityRole?: AccessibilityRole
  accessibilityState?: AccessibilityState
  accessibilityLabel: string
}

/** A row in a picker sheet (place, tag, parent tag): indented by depth, one name line, optional path line. */
export function PickerRow({
  name,
  depth = 0,
  path,
  leading,
  trailing,
  selected = false,
  onPress,
  accessibilityRole = 'button',
  accessibilityState = { selected },
  accessibilityLabel,
}: PickerRowProps) {
  const { theme } = useUnistyles()
  return (
    <PressableFeedback
      style={styles.row(depth)}
      onPress={onPress}
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityState}
      accessibilityLabel={accessibilityLabel}
    >
      <View style={styles.leading}>{leading}</View>
      <View style={styles.text}>
        <Text style={styles.name(selected)} numberOfLines={1}>
          {name}
        </Text>
        {path ? (
          <Text style={styles.path} numberOfLines={1}>
            {path}
          </Text>
        ) : null}
      </View>
      {trailing ??
        (selected ? (
          <Icon name={{ ios: 'checkmark', android: 'check' }} size={18} color={theme.colors.primary} />
        ) : null)}
    </PressableFeedback>
  )
}

interface PickerCreateRowProps {
  /** What gets created, for the accessibility label: "place", "tag". */
  noun: string
  query: string
  pending: boolean
  onPress: () => void
}

/** "Create “query”" row shown when a picker search has no exact match. */
export function PickerCreateRow({ noun, query, pending, onPress }: PickerCreateRowProps) {
  const { theme } = useUnistyles()
  return (
    <PressableFeedback
      style={styles.row(0)}
      onPress={onPress}
      disabled={pending}
      accessibilityRole="button"
      accessibilityLabel={`Create ${noun} ${query}`}
    >
      <View style={styles.leading}>
        <Icon name={{ ios: 'plus', android: 'add' }} size={18} color={theme.colors.primary} />
      </View>
      <Text style={styles.create}>{pending ? 'Creating…' : `Create “${query}”`}</Text>
    </PressableFeedback>
  )
}

const styles = StyleSheet.create((theme) => ({
  loading: {
    paddingVertical: theme.spacing(10),
  },
  row: (depth: number) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing(3),
    minHeight: 48,
    paddingLeft: theme.spacing(4) + depth * theme.spacing(5),
    paddingRight: theme.spacing(4),
    overflow: 'hidden',
  }),
  leading: {
    width: 18,
    alignItems: 'center',
  },
  text: {
    flex: 1,
  },
  name: (selected: boolean) => ({
    ...theme.type.body,
    fontWeight: selected ? '600' : '400',
    color: selected ? theme.colors.primary : theme.colors.text,
  }),
  path: {
    ...theme.type.meta,
    color: theme.colors.textMuted,
  },
  create: {
    ...theme.type.body,
    color: theme.colors.primary,
  },
}))
