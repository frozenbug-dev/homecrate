import { useEffect, useRef } from 'react'
import { View, useWindowDimensions } from 'react-native'
import Animated, {
  Easing,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { StyleSheet } from 'react-native-unistyles'

export interface FrameRect {
  x: number
  y: number
  width: number
  height: number
}

interface Point {
  x: number
  y: number
}

/** Idle: long, soft arcs. Locked onto a code: short brackets with a small radius. */
const IDLE_ARM = 64
const IDLE_RADIUS = 44
const LOCKED_ARM = 26
const LOCKED_RADIUS = 14
const STROKE = 3.5
/** Space between a code's outline and the frame. */
const PADDING = 14
/** Smallest frame around a tiny code. */
const MIN_SIZE = 72
/** No sighting for this long and the frame lets go of the code. */
const LOST_MS = 600
/** How far the idle frame breathes in, per side. */
const BREATH = 6
/** Locked: the code is lightened a little and everything else dimmed. */
const HIGHLIGHT_ALPHA = 0.14
const DIM_ALPHA = 0.45

// Critically damped-ish: follows a moving code smoothly without wobbling.
const FOLLOW = { damping: 26, stiffness: 260, mass: 1, reduceMotion: ReduceMotion.System }
const LOCK = { duration: 180, reduceMotion: ReduceMotion.System }
const RELEASE = { duration: 260, reduceMotion: ReduceMotion.System }

type ScanFrameState = ReturnType<typeof useScanFrame>

/**
 * State for {@link ScanFrame}. Lives in shared values, so following a code
 * (several times a second) never re-renders the screen: call `track` with a
 * code's corner points each time the scanner sees it.
 */
export function useScanFrame(idle: FrameRect, bounds: { width: number; height: number }) {
  const x = useSharedValue(idle.x)
  const y = useSharedValue(idle.y)
  const width = useSharedValue(idle.width)
  const height = useSharedValue(idle.height)
  /** 0 searching → 1 locked onto a code. */
  const locked = useSharedValue(0)
  const isLocked = useRef(false)
  const isHeld = useRef(false)
  const lostTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const moveTo = (r: FrameRect) => {
    x.value = withSpring(r.x, FOLLOW)
    y.value = withSpring(r.y, FOLLOW)
    width.value = withSpring(r.width, FOLLOW)
    height.value = withSpring(r.height, FOLLOW)
  }

  const release = () => {
    lostTimer.current = null
    isLocked.current = false
    moveTo(idle)
    locked.value = withTiming(0, RELEASE)
  }

  /** Locks onto (or follows) a code outlined by `corners`, in the same coordinates as the frame. */
  const track = (corners: Point[]) => {
    if (!corners.length || isHeld.current) return
    const xs = corners.map((p) => p.x)
    const ys = corners.map((p) => p.y)
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2
    const w = Math.max(MIN_SIZE, Math.max(...xs) - Math.min(...xs) + PADDING * 2)
    const h = Math.max(MIN_SIZE, Math.max(...ys) - Math.min(...ys) + PADDING * 2)
    const left = Math.min(Math.max(0, cx - w / 2), Math.max(0, bounds.width - w))
    const top = Math.min(Math.max(0, cy - h / 2), Math.max(0, bounds.height - h))
    moveTo({ x: left, y: top, width: w, height: h })
    if (!isLocked.current) {
      isLocked.current = true
      locked.value = withTiming(1, LOCK)
    }
    if (lostTimer.current) clearTimeout(lostTimer.current)
    lostTimer.current = setTimeout(release, LOST_MS)
  }

  /** Freezes the frame where it is (the picture is frozen too): sightings are ignored until `resume`. */
  const hold = () => {
    isHeld.current = true
    if (lostTimer.current) clearTimeout(lostTimer.current)
    lostTimer.current = null
  }

  /** Back to live: follows codes again, and lets go if none is in view. */
  const resume = () => {
    isHeld.current = false
    if (isLocked.current) lostTimer.current = setTimeout(release, LOST_MS)
  }

  // Follow layout changes (rotation, split screen) while searching.
  useEffect(() => {
    if (isLocked.current) return
    x.value = idle.x
    y.value = idle.y
    width.value = idle.width
    height.value = idle.height
    // Shared values are stable; only the idle rect matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idle.x, idle.y, idle.width, idle.height])

  useEffect(
    () => () => {
      if (lostTimer.current) clearTimeout(lostTimer.current)
    },
    [],
  )

  return { x, y, width, height, locked, track, hold, resume }
}

/**
 * Lens-style viewfinder: soft arc corners that gently breathe while
 * searching, then spring onto the code the scanner found, lightening it and
 * dimming everything else. Render it over the camera, full screen.
 */
export function ScanFrame({ frame }: { frame: ScanFrameState }) {
  const reducedMotion = useReducedMotion()
  const window = useWindowDimensions()
  const breath = useSharedValue(0)

  useEffect(() => {
    if (reducedMotion) return
    const ease = { duration: 1200, easing: Easing.inOut(Easing.sin) }
    breath.value = withRepeat(withSequence(withTiming(1, ease), withTiming(0, ease)), -1)
  }, [breath, reducedMotion])

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Mask frame={frame} breath={breath} reach={Math.max(window.width, window.height)} />
      <Highlight frame={frame} breath={breath} />
      <Corner frame={frame} breath={breath} corner="tl" />
      <Corner frame={frame} breath={breath} corner="tr" />
      <Corner frame={frame} breath={breath} corner="bl" />
      <Corner frame={frame} breath={breath} corner="br" />
    </View>
  )
}

/** An rgba() alpha: tiny values would otherwise print as `8e-7`, which isn't a valid colour. */
function alpha(value: number) {
  'worklet'
  return value.toFixed(3)
}

/** The frame as drawn: the idle frame breathes in, a locked one holds still. */
function drawn(frame: ScanFrameState, breath: SharedValue<number>) {
  'worklet'
  const inset = breath.value * BREATH * (1 - frame.locked.value)
  return {
    x: frame.x.value + inset,
    y: frame.y.value + inset,
    width: Math.max(0, frame.width.value - inset * 2),
    height: Math.max(0, frame.height.value - inset * 2),
  }
}

function cornerShape(frame: ScanFrameState, width: number, height: number) {
  'worklet'
  const arm = Math.min(interpolate(frame.locked.value, [0, 1], [IDLE_ARM, LOCKED_ARM]), width / 2, height / 2)
  const radius = Math.min(interpolate(frame.locked.value, [0, 1], [IDLE_RADIUS, LOCKED_RADIUS]), arm)
  return { arm, radius }
}

/**
 * One bracket: a fully bordered rounded square, clipped to one corner. A
 * border on every side lets Core Animation draw it on iOS; a border on only
 * two sides is redrawn as a bitmap on the main thread whenever it changes.
 */
function Corner({
  frame,
  breath,
  corner,
}: {
  frame: ScanFrameState
  breath: SharedValue<number>
  corner: 'tl' | 'tr' | 'bl' | 'br'
}) {
  const clip = useAnimatedStyle(() => {
    const r = drawn(frame, breath)
    const { arm } = cornerShape(frame, r.width, r.height)
    const right = corner === 'tr' || corner === 'br'
    const bottom = corner === 'bl' || corner === 'br'
    return {
      left: right ? r.x + r.width - arm : r.x,
      top: bottom ? r.y + r.height - arm : r.y,
      width: arm,
      height: arm,
    }
  })
  const ring = useAnimatedStyle(() => {
    const r = drawn(frame, breath)
    return { borderRadius: cornerShape(frame, r.width, r.height).radius }
  })
  return (
    <Animated.View style={[styles.cornerClip, clip]}>
      <Animated.View style={[styles.ring, styles[corner], ring]} />
    </Animated.View>
  )
}

function Highlight({ frame, breath }: { frame: ScanFrameState; breath: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const r = drawn(frame, breath)
    return {
      left: r.x,
      top: r.y,
      width: r.width,
      height: r.height,
      borderRadius: cornerShape(frame, r.width, r.height).radius,
      // Fade by colour, not `opacity`: an animated opacity that starts at 0 never
      // showed these plain views on Android.
      backgroundColor: `rgba(255, 255, 255, ${alpha(HIGHLIGHT_ALPHA * frame.locked.value)})`,
    }
  })
  return <Animated.View style={[styles.highlight, style]} />
}

/**
 * Dims everything but the frame while locked, leaving a hole with the frame's
 * rounded corners. It's a border, `reach` wide, around the frame: a border's
 * inner corners are rounded by the outer radius minus its width, so an outer
 * radius of (frame radius + reach) gives the hole exactly the frame's radius.
 * It clips (`overflow: 'hidden'`) so iOS draws the border with Core Animation
 * instead of redrawing a screen-sized bitmap on every frame.
 */
function Mask({ frame, breath, reach }: { frame: ScanFrameState; breath: SharedValue<number>; reach: number }) {
  const style = useAnimatedStyle(() => {
    const r = drawn(frame, breath)
    return {
      left: r.x - reach,
      top: r.y - reach,
      width: r.width + reach * 2,
      height: r.height + reach * 2,
      borderRadius: cornerShape(frame, r.width, r.height).radius + reach,
      borderWidth: reach,
      borderColor: `rgba(0, 0, 0, ${alpha(DIM_ALPHA * frame.locked.value)})`,
    }
  })
  return <Animated.View style={[styles.mask, style]} />
}

const styles = StyleSheet.create({
  cornerClip: {
    position: 'absolute',
    overflow: 'hidden',
  },
  /** Bigger than any arm, so only the one corner shows through the clip. */
  ring: {
    position: 'absolute',
    width: IDLE_ARM * 2,
    height: IDLE_ARM * 2,
    borderWidth: STROKE,
    borderColor: '#ffffff',
    overflow: 'hidden',
  },
  tl: { left: 0, top: 0 },
  tr: { right: 0, top: 0 },
  bl: { left: 0, bottom: 0 },
  br: { right: 0, bottom: 0 },
  highlight: {
    position: 'absolute',
  },
  mask: {
    position: 'absolute',
    overflow: 'hidden',
  },
})
