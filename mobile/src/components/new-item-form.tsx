import { Host, Switch } from '@expo/ui'
import { useForm } from '@tanstack/react-form'
import { useQuery } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useRef, useState } from 'react'
import { Alert, Text, View, type TextInputInstance } from 'react-native'
import { ScrollView } from 'react-native-gesture-handler'
import { StyleSheet, useUnistyles } from 'react-native-unistyles'

import { FormField } from './form-field'
import { FormSheet } from './form-sheet'
import { Image } from './image'
import { Icon, icons } from './icon'
import { PressableFeedback } from './pressable-feedback'
import { PropertyChip } from './property-chip'
import { SheetHeader } from './sheet-header'
import { unwrap } from '@/lib/api/api'
import { useCreateEntity } from '@/lib/api/mutations'
import { entityTypesQuery, tagsQuery } from '@/lib/api/queries'
import { useSession } from '@/lib/auth/session'
import { quickAddMemory } from '@/lib/quick-add-memory'
import { attachRemotePhoto, enqueueUploads } from '@/lib/uploads'
import { useSheets } from '@/lib/use-sheets'

interface PendingPhoto {
  uri: string
  name: string
  mimeType?: string
  /** The looked-up product's picture; it sits after your own photos. */
  product?: boolean
}

/** The scanned product's picture, as the first pending photo. */
function productPhoto(uri: string | undefined): PendingPhoto[] {
  return uri ? [{ uri, name: `product-${Date.now()}.jpg`, mimeType: 'image/jpeg', product: true }] : []
}

/** What the form starts with. All optional; route params use the same names. */
export interface NewItemPrefill {
  kind?: 'item' | 'place'
  parentId?: string
  parentName?: string
  tagId?: string
  // From a scanned product barcode.
  name?: string
  description?: string
  manufacturer?: string
  modelNumber?: string
  imageUrl?: string
  barcode?: string
}

interface NewItemFormProps {
  prefill: NewItemPrefill
  /** Cancel / Done. */
  onClose: () => void
  /** The item was added (and "add another" is off). */
  onAdded: () => void
  /** Focus the name field (and open the keyboard) straight away. */
  autoFocus?: boolean
}

/**
 * Quick add for items and places, in a form sheet. Opened with optional
 * `parentId` / `tagId` (from a place or tag page); otherwise it reuses the
 * last place and tags. Photos taken here upload once the item exists.
 */
export function NewItemForm({ prefill: params, onClose, onAdded, autoFocus = true }: NewItemFormProps) {
  const isPlace = params.kind === 'place'
  const { api, session } = useSession()
  const sheets = useSheets()
  const { theme } = useUnistyles()
  const create = useCreateEntity()
  const types = useQuery(entityTypesQuery(api))
  const tags = useQuery(tagsQuery(api))
  const nameRef = useRef<TextInputInstance>(null)

  const [place, setPlace] = useState<{ id: string | null; name: string } | null>(() =>
    params.parentId
      ? { id: params.parentId, name: params.parentName ?? 'Place' }
      : isPlace
        ? null
        : quickAddMemory.place,
  )
  const [tagIds, setTagIds] = useState<string[]>(() =>
    params.tagId ? [params.tagId] : isPlace ? [] : quickAddMemory.tagIds,
  )
  const [addAnother, setAddAnother] = useState(false)
  const [added, setAdded] = useState(0)
  const [photos, setPhotos] = useState<PendingPhoto[]>(() => productPhoto(params.imageUrl))
  const scanned = !!params.barcode

  // Items have no barcode field, but notes are searched, so keeping it there
  // lets the next scan of this barcode find the item.
  const barcodeNotes = params.barcode ? `Barcode: ${params.barcode}` : ''

  // Your own photos go before the product's, so the first of them is the cover.
  const takePhotos = () =>
    sheets.capturePhotos({
      onDone: (shots) =>
        setPhotos((p) => [
          ...p.filter((x) => !x.product),
          ...shots.map((s) => ({ ...s, mimeType: 'image/jpeg' })),
          ...p.filter((x) => x.product),
        ]),
    })

  const form = useForm({
    defaultValues: {
      name: params.name ?? '',
      quantity: '1',
      description: params.description ?? '',
      manufacturer: params.manufacturer ?? '',
      modelNumber: params.modelNumber ?? '',
      notes: barcodeNotes,
    },
    onSubmit: async ({ value, formApi }) => {
      const quantity = Number(value.quantity.replace(',', '.'))
      const locationType = types.data?.find((t) => t.isLocation)
      const created = await create.mutateAsync({
        name: value.name.trim(),
        manufacturer: value.manufacturer.trim() || undefined,
        modelNumber: value.modelNumber.trim() || undefined,
        description: value.description.trim() || undefined,
        quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
        parentId: place?.id ?? undefined,
        tagIds: tagIds.length ? tagIds : undefined,
        entityTypeId: isPlace ? locationType?.id : undefined,
      })
      if (created.id && session) {
        // The first photo is the cover. A remote product photo is downloaded
        // first; failing that just means no product photo.
        const local = photos.flatMap((p, i) =>
          p.uri.startsWith('http') ? [] : [{ ...p, kind: 'photo' as const, primary: i === 0 }],
        )
        if (local.length) enqueueUploads(session, created.id, local)
        photos.forEach((p, i) => {
          if (p.uri.startsWith('http')) void attachRemotePhoto(session, created.id!, p.uri, i === 0)
        })
      }
      // Notes can't be set on create, so they follow in a patch.
      const notes = value.notes.trim()
      if (notes && created.id && api) {
        const id = created.id
        await unwrap(api.PATCH('/v1/entities/{id}', { params: { path: { id } }, body: { id, notes } })).catch(() =>
          Alert.alert(
            `${created.name ?? 'The item'} was added`,
            'But its notes couldn’t be saved. Add them from the item page.',
          ),
        )
      }
      if (!isPlace) {
        quickAddMemory.place = place?.id ? { id: place.id, name: place.name } : null
        quickAddMemory.tagIds = tagIds
      }
      if (addAnother) {
        setAdded((n) => n + 1)
        setPhotos([])
        formApi.reset()
        nameRef.current?.focus()
      } else {
        onAdded()
      }
    },
  })

  const tagNames = tagIds.map((id) => tags.data?.find((t) => t.id === id)?.name).filter(Boolean)
  const what = isPlace ? 'place' : 'item'

  return (
    <FormSheet
      header={
        <form.Subscribe selector={(s) => [s.isSubmitting, !s.values.name.trim()] as const}>
          {([isSubmitting, empty]) => (
            <SheetHeader
              title={isPlace ? 'New place' : 'New item'}
              left={{ label: added ? 'Done' : 'Cancel', onPress: onClose }}
              right={{
                label: isSubmitting ? 'Adding…' : 'Add',
                primary: true,
                disabled: isSubmitting || empty,
                onPress: form.handleSubmit,
              }}
            />
          )}
        </form.Subscribe>
      }
    >
      <form.Field name="name" validators={{ onSubmit: ({ value }) => (value.trim() ? undefined : 'Give it a name') }}>
        {(field) => (
          <FormField
            ref={nameRef}
            label="Name"
            placeholder={isPlace ? 'Garage, Shelf 2, Blue box…' : 'Cordless drill'}
            value={field.state.value}
            onChangeText={field.handleChange}
            onBlur={field.handleBlur}
            error={field.state.meta.errors[0] as string | undefined}
            autoCapitalize="words"
            autoFocus={autoFocus}
          />
        )}
      </form.Field>

      {photos.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
          <PressableFeedback
            onPress={takePhotos}
            feedback="scale"
            style={[styles.camera, styles.photo]}
            accessibilityRole="button"
            accessibilityLabel="Take more photos"
          >
            <Icon name={{ ios: 'camera', android: 'photo_camera' }} size={22} color={theme.colors.textMuted} />
            <Text style={styles.cameraLabel}>Add</Text>
          </PressableFeedback>
          {photos.map((p, i) => (
            <PressableFeedback
              key={p.uri}
              onPress={() => {
                Haptics.selectionAsync()
                setPhotos((all) => all.filter((x) => x.uri !== p.uri))
              }}
              feedback="scale"
              style={styles.photo}
              accessibilityRole="button"
              accessibilityLabel={`Photo ${i + 1}${i === 0 ? ', cover' : ''}. Remove`}
            >
              <Image source={{ uri: p.uri }} style={styles.photoImage} contentFit="cover" />
              <View style={styles.remove}>
                <Icon name={{ ios: 'xmark', android: 'close' }} size={12} color="#ffffff" />
              </View>
            </PressableFeedback>
          ))}
        </ScrollView>
      ) : (
        <PressableFeedback
          onPress={takePhotos}
          feedback="scale"
          style={[styles.camera, styles.cameraWide]}
          accessibilityRole="button"
          accessibilityLabel="Take photos"
        >
          <Icon name={{ ios: 'camera', android: 'photo_camera' }} size={26} color={theme.colors.textMuted} />
          <Text style={styles.cameraLabel}>Take photos</Text>
        </PressableFeedback>
      )}

      <View style={styles.chips}>
        <PropertyChip
          icon={icons.place}
          label={place?.name ?? (isPlace ? 'Top level' : 'No place')}
          empty={!place}
          accessibilityLabel={`${isPlace ? 'Inside' : 'Place'}: ${place?.name ?? 'none'}. Change`}
          onPress={() =>
            sheets.pickPlace({
              title: isPlace ? 'Inside' : 'Place',
              selectedId: place?.id ?? null,
              allowTopLevel: isPlace,
              onSelect: (p) => {
                setPlace(p.id ? p : null)
                Haptics.selectionAsync()
              },
            })
          }
        />
        {!isPlace ? (
          <PropertyChip
            icon={icons.tag}
            label={tagNames.length ? tagNames.join(', ') : 'Tags'}
            empty={!tagNames.length}
            onPress={() => sheets.pickTags({ selectedIds: tagIds, onChange: setTagIds })}
          />
        ) : null}
      </View>

      {!isPlace ? (
        <form.Field name="quantity">
          {(field) => (
            <FormField
              label="Quantity"
              value={field.state.value}
              onChangeText={field.handleChange}
              keyboardType="number-pad"
              inputMode="numeric"
              selectTextOnFocus
            />
          )}
        </form.Field>
      ) : null}

      {scanned && !isPlace ? (
        <View style={styles.pair}>
          <form.Field name="manufacturer">
            {(field) => (
              <View style={styles.flex}>
                <FormField
                  label="Manufacturer"
                  placeholder="Optional"
                  value={field.state.value}
                  onChangeText={field.handleChange}
                  autoCapitalize="words"
                />
              </View>
            )}
          </form.Field>
          <form.Field name="modelNumber">
            {(field) => (
              <View style={styles.flex}>
                <FormField
                  label="Model number"
                  placeholder="Optional"
                  value={field.state.value}
                  onChangeText={field.handleChange}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
              </View>
            )}
          </form.Field>
        </View>
      ) : null}

      <form.Field name="description">
        {(field) => (
          <FormField
            label="Description"
            placeholder="Optional"
            value={field.state.value}
            onChangeText={field.handleChange}
            multiline
            autoCapitalize="sentences"
            style={styles.multiline}
          />
        )}
      </form.Field>

      <form.Field name="notes">
        {(field) => (
          <FormField
            label="Notes"
            placeholder="Optional"
            value={field.state.value}
            onChangeText={field.handleChange}
            multiline
            autoCapitalize="sentences"
            style={styles.multiline}
            onSubmit={form.handleSubmit}
          />
        )}
      </form.Field>

      <Host matchContents={{ vertical: true }} style={styles.switch}>
        <Switch label={`Add another ${what} after this`} value={addAnother} onValueChange={setAddAnother} />
      </Host>
      {added ? (
        <Text style={styles.added} accessibilityLiveRegion="polite">
          {added} added
        </Text>
      ) : null}
    </FormSheet>
  )
}

const styles = StyleSheet.create((theme) => ({
  pair: {
    flexDirection: 'row',
    gap: theme.spacing(3),
  },
  flex: {
    flex: 1,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing(2),
  },
  photos: {
    gap: theme.spacing(2),
  },
  // Same dashed "add" tile as the photos on the item page.
  camera: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  cameraWide: {
    gap: theme.spacing(1),
    height: 104,
    borderRadius: theme.radius.md,
  },
  cameraLabel: {
    ...theme.type.meta,
    color: theme.colors.textMuted,
  },
  photo: {
    width: 72,
    height: 72,
    borderRadius: theme.radius.sm,
    overflow: 'hidden',
  },
  photoImage: {
    width: 72,
    height: 72,
  },
  remove: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  multiline: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  switch: {
    width: '100%',
  },
  added: {
    ...theme.type.meta,
    color: theme.colors.success,
  },
}))
