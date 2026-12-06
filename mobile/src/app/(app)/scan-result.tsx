import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Text, View } from 'react-native'
import { ScrollView } from 'react-native-gesture-handler'
import { StyleSheet, useUnistyles } from 'react-native-unistyles'

import { ActionButton } from '@/components/action-button'
import { EntityThumb } from '@/components/entity-thumb'
import { Icon } from '@/components/icon'
import { Image } from '@/components/image'
import { PressableFeedback } from '@/components/pressable-feedback'
import type { EntitySummary } from '@/lib/api/api'
import type { ProductInfo, ScanResult } from '@/lib/scan'
import { useSheetRequest } from '@/lib/use-sheets'

/**
 * What the scanner found, in a sheet over the frozen scanner (Lens-style).
 * Closing it takes the scanner back to live.
 */
export default function ScanResultSheet() {
  const router = useRouter()
  const request = useSheetRequest('scanResult')
  if (!request) return null

  // Leave the sheet first; the scanner then takes you on from there.
  const open = (entity: EntitySummary) => {
    router.back()
    request.onOpen(entity)
  }
  const add = (code: string, product: ProductInfo | undefined) => {
    router.back()
    request.onAdd(code, product)
  }

  return (
    <View style={styles.root}>
      <FindResult result={request.result} onOpen={open} onAdd={add} />
    </View>
  )
}

function FindResult({
  result,
  onOpen,
  onAdd,
}: {
  result: ScanResult
  onOpen: (e: EntitySummary) => void
  onAdd: (code: string, product: ProductInfo | undefined) => void
}) {
  const { theme } = useUnistyles()
  // Providers can disagree about a code, so you pick which answer to use.
  const [picked, setPicked] = useState(0)

  if (result.kind === 'entity') {
    const e = result.entity
    const where = e.entityType?.isLocation ? 'Place' : e.parent?.name ? `In ${e.parent.name}` : undefined
    return (
      <View style={styles.result}>
        <EntityLine entity={e} subtitle={where} />
        <ActionButton label={e.entityType?.isLocation ? 'Open place' : 'Open item'} onPress={() => onOpen(e)} />
      </View>
    )
  }

  if (result.kind === 'product') {
    const { products } = result
    const p = products[picked] ?? products[0]
    return (
      <View style={styles.result}>
        {products.length > 1 ? (
          <ScrollView style={styles.matches} contentContainerStyle={styles.matchesContent}>
            <Text style={styles.label}>Pick the right product</Text>
            {products.map((option, i) => (
              <PressableFeedback
                key={`${option.source}-${i}`}
                onPress={() => {
                  Haptics.selectionAsync()
                  setPicked(i)
                }}
                style={[styles.option, i === picked && styles.optionPicked]}
                accessibilityRole="radio"
                accessibilityState={{ selected: i === picked }}
                accessibilityLabel={`${option.name}${option.source ? `, from ${option.source}` : ''}`}
              >
                <ProductLine product={option} code={result.code} />
                {i === picked ? (
                  <Icon name={{ ios: 'checkmark', android: 'check' }} size={18} color={theme.colors.text} />
                ) : null}
              </PressableFeedback>
            ))}
          </ScrollView>
        ) : (
          <ProductLine product={p} code={result.code} />
        )}
        {result.matches.length ? (
          <ScrollView style={styles.matches} contentContainerStyle={styles.matchesContent}>
            <Text style={styles.label}>You may already have it</Text>
            {result.matches.map((m) => (
              <PressableFeedback
                key={m.id}
                onPress={() => onOpen(m)}
                accessibilityRole="button"
                accessibilityLabel={`Open ${m.name}`}
              >
                <EntityLine entity={m} subtitle={m.parent?.name} />
              </PressableFeedback>
            ))}
          </ScrollView>
        ) : null}
        <ActionButton label="Add as new item" onPress={() => onAdd(result.code, p)} />
      </View>
    )
  }

  return (
    <View style={styles.result}>
      <Text style={styles.name}>Nothing found</Text>
      <Text style={styles.muted} numberOfLines={3}>
        {result.message}
      </Text>
    </View>
  )
}

function EntityLine({ entity, subtitle }: { entity: EntitySummary; subtitle?: string }) {
  return (
    <View style={styles.entity}>
      <EntityThumb entity={entity} size={44} />
      <View style={styles.flex}>
        <Text style={styles.name} numberOfLines={1}>
          {entity.name}
        </Text>
        {subtitle ? (
          <Text style={styles.muted} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  )
}

function ProductLine({ product, code }: { product: ProductInfo | undefined; code: string }) {
  return (
    <View style={[styles.entity, styles.flex]}>
      {product?.image ? (
        <Image source={{ uri: product.image }} style={styles.productImage} contentFit="cover" />
      ) : (
        <View style={styles.productImage}>
          <Icon name={{ ios: 'barcode', android: 'barcode' }} size={20} />
        </View>
      )}
      <View style={styles.flex}>
        <Text style={styles.name} numberOfLines={2}>
          {product?.name ?? 'Unknown product'}
        </Text>
        <Text style={styles.muted} numberOfLines={1}>
          {[product?.manufacturer, product?.source ?? code].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create((theme, rt) => ({
  // Sized to its content: the sheet fits it.
  root: {
    backgroundColor: theme.colors.background,
    padding: theme.spacing(4),
    paddingTop: theme.spacing(6),
    paddingBottom: rt.insets.bottom + theme.spacing(4),
  },
  flex: {
    flex: 1,
  },
  result: {
    gap: theme.spacing(3),
  },
  entity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing(3),
    paddingVertical: theme.spacing(1),
  },
  name: {
    ...theme.type.rowTitle,
    fontSize: 16,
    color: theme.colors.text,
  },
  muted: {
    ...theme.type.meta,
    color: theme.colors.textMuted,
  },
  label: {
    ...theme.type.label,
    color: theme.colors.textMuted,
  },
  productImage: {
    width: 56,
    height: 56,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
  },
  matches: {
    maxHeight: 200,
  },
  matchesContent: {
    gap: theme.spacing(1),
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing(2),
    paddingHorizontal: theme.spacing(2),
    borderRadius: theme.radius.md,
    overflow: 'hidden',
  },
  optionPicked: {
    backgroundColor: theme.colors.surfaceSelected,
  },
}))
