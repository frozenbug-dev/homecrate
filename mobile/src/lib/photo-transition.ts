import { useEffect, useRef, type ComponentRef, type RefObject } from 'react'
import { Dimensions, type View } from 'react-native'
import { Easing, Extrapolation, interpolate, makeMutable, useAnimatedStyle } from 'react-native-reanimated'

/**
 * Shared state for the photo viewer's open/close morph: where each photo sits
 * on the screen behind (its "slot"), the photos' aspect ratios, and which slot
 * is hidden while its photo is out in the viewer.
 */

/** Where a photo was opened from. A photo can appear in both at once. */
export type PhotoSource = 'cover' | 'strip'

export interface SlotRect {
  x: number
  y: number
  width: number
  height: number
  radius: number
}

type SlotRef = RefObject<ComponentRef<typeof View> | null>

const slots = new Map<string, { ref: SlotRef; radius: number }>()
const aspects = new Map<string, number>()
/**
 * The hidden slot's key. A shared value, not React state, so the viewer can
 * show the real photo again on the UI thread in the same frame its flying copy
 * lands, without waiting for a re-render or for the viewer to be removed.
 */
const hiddenSlot = makeMutable<string | null>(null)

const slotKey = (source: PhotoSource, id: string) => `${source}:${id}`

/**
 * Registers a view as the on-screen slot of a photo. Put the returned ref and
 * style on an `Animated.View` around the image: the style hides it while its
 * photo is out in the viewer, so the photo looks like it left its place rather
 * than being copied.
 */
export function usePhotoSlot(source: PhotoSource, id: string, radius = 0) {
  const ref: SlotRef = useRef(null)
  const key = slotKey(source, id)

  useEffect(() => {
    slots.set(key, { ref, radius })
    return () => {
      if (slots.get(key)?.ref === ref) slots.delete(key)
    }
  }, [key, radius])

  const style = useAnimatedStyle(() => ({ opacity: hiddenSlot.value === key ? 0 : 1 }))
  return { ref, style }
}

/** The slot's current position in the window, or null when it isn't on screen. */
export function measureSlot(source: PhotoSource, id: string): Promise<SlotRect | null> {
  const slot = slots.get(slotKey(source, id))
  const view = slot?.ref.current
  if (!slot || !view) return Promise.resolve(null)
  return new Promise((resolve) => {
    view.measureInWindow((x, y, width, height) => {
      const screen = Dimensions.get('window')
      const onScreen =
        width > 0 && height > 0 && x < screen.width && x + width > 0 && y < screen.height && y + height > 0
      resolve(onScreen ? { x, y, width, height, radius: slot.radius } : null)
    })
  })
}

/** Hides one slot (the photo currently "out" in the viewer), or none. */
export function setHiddenSlot(source: PhotoSource | null, id?: string) {
  hiddenSlot.value = source && id ? slotKey(source, id) : null
}

/** Shows every slot again, from the UI thread (in the frame the viewer's photo lands). */
export function showSlots() {
  'worklet'
  hiddenSlot.value = null
}

/** Records a photo's aspect ratio from an image's onLoad (thumbnails keep it too). */
export function rememberAspect(id: string, width?: number, height?: number) {
  if (width && height) aspects.set(id, width / height)
}

export function photoAspect(id: string) {
  return aspects.get(id)
}

/* Viewer motion, shared by the item photo viewer and the capture review so both feel the same. */

/** Drag this far, or flick down this fast, to close. */
export const DISMISS_DISTANCE = 120
export const DISMISS_VELOCITY = 900
/**
 * The flight back into the slot. A timing (decelerating), not a spring: a
 * duration-based spring runs ~1.5× its duration while settling invisibly, so
 * its end callback (which removes the viewer) came long after the photo had
 * visibly landed, leaving it drawn over the header for a moment.
 */
export const CLOSE = { duration: 340, easing: Easing.bezier(0.2, 0, 0, 1) }
export const CLOSE_FADE = { duration: 260, easing: Easing.out(Easing.cubic) }
export const SNAP_BACK = { damping: 20, stiffness: 220 }
export const FADE = { duration: 200 }

/** How much the photo shrinks as it's dragged down. */
export function dragScale(dy: number, screenHeight: number) {
  'worklet'
  return interpolate(dy, [0, screenHeight * 0.5], [1, 0.65], Extrapolation.CLAMP)
}

/** Frame of the photo flying between two slots, `t` (0–1) of the way from `a` to `b`. */
export function flightFrame(a: SlotRect, b: SlotRect, t: number) {
  'worklet'
  const mix = (u: number, v: number) => u + (v - u) * t
  return {
    left: mix(a.x, b.x),
    top: mix(a.y, b.y),
    width: mix(a.width, b.width),
    height: mix(a.height, b.height),
    borderRadius: mix(a.radius, b.radius),
  }
}
