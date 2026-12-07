import * as Haptics from 'expo-haptics'
import { useNavigation, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import { ScrollView } from 'react-native-gesture-handler'
import { loadImage } from 'react-native-nitro-image'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'
import { StyleSheet, useUnistyles } from 'react-native-unistyles'

import { ActionButton } from '@/components/action-button'
import { EntityThumb } from '@/components/entity-thumb'
import { Icon } from '@/components/icon'
import { Image } from '@/components/image'
import { NewItemForm } from '@/components/new-item-form'
import { PressableFeedback } from '@/components/pressable-feedback'
import type { EntitySummary } from '@/lib/api/api'
import type { ProductInfo, ScanResult } from '@/lib/scan'
import { useSheetRequest } from '@/lib/use-sheets'

/** The new-item form's detents, as in its own sheet. */
const FORM_DETENTS = [0.75, 1]

/**
 * What the scanner found, in a sheet over the frozen scanner (Lens-style).
 * Closing it takes the scanner back to live. Adding a product grows this
 * sheet into the new-item form, rather than swapping sheets.
 */
export default function ScanResultSheet() {
  const router = useRouter()
  const navigation = useNavigation()
  const request = useSheetRequest('scanResult')
  const [adding, setAdding] = useState<{ code: string; product: ProductInfo | undefined } | null>(null)
  if (!request) return null

  // Leave the sheet first; the scanner then takes you on from there.
  const open = (entity: EntitySummary) => {
    router.back()
    request.onOpen(entity)
  }
  // The native sheet animates up to the form's height while the content cross-fades.
  const add = (code: string, product: ProductInfo | undefined) => {
    navigation.setOptions({ sheetAllowedDetents: FORM_DETENTS })
    setAdding({ code, product })
  }

  if (adding) {
    const { code, product } = adding
    return (
      <Animated.View style={styles.flex} entering={FadeIn.duration(200).delay(80)}>
        <NewItemForm
          prefill={{
            name: product?.name,
            description: product?.description,
            manufacturer: product?.manufacturer,
            modelNumber: product?.modelNumber,
            imageUrl: product?.image,
            barcode: code,
          }}
          // Cancel goes back to the scanner; adding closes it too.
          onClose={() => router.back()}
          onAdded={() => {
            router.back()
            request.onAdded()
          }}
          // Opening the keyboard while the sheet grows fights the animation;
          // only do it when there's no name to start from.
          autoFocus={!product?.name}
        />
      </Animated.View>
    )
  }

  return (
    <Animated.View style={styles.root} exiting={FadeOut.duration(120)}>
      <FindResult result={request.result} onOpen={open} onAdd={add} />
    </Animated.View>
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
  // Same barcode, so another answer's picture stands in for a broken one.
  const products = result.kind === 'product' ? result.products : []
  const pickedProduct = products[picked] ?? products[0]
  const image = useFirstLoadingImage([pickedProduct?.image, ...products.map((p) => p.image)])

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
        <ActionButton label="Add as new item" onPress={() => onAdd(result.code, p && { ...p, image })} />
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

/**
 * The first of `uris` that loads (product image hosts do go away). Until
 * that's known, the first one.
 */
function useFirstLoadingImage(uris: (string | undefined)[]) {
  const candidates = [...new Set(uris.filter((u): u is string => !!u))]
  const key = candidates.join('\n')
  const [found, setFound] = useState<{ key: string; uri: string | undefined } | null>(null)
  useEffect(() => {
    let cancelled = false
    void (async () => {
      for (const uri of key ? key.split('\n') : []) {
        try {
          // Also warms the image cache, so the form shows it straight away.
          await loadImage({ url: uri })
          if (!cancelled) setFound({ key, uri })
          return
        } catch {
          // Try the next one.
        }
      }
      if (!cancelled) setFound({ key, uri: undefined })
    })()
    return () => {
      cancelled = true
    }
  }, [key])
  return found?.key === key ? found.uri : candidates[0]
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
