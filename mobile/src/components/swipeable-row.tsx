import * as Haptics from 'expo-haptics'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Platform, Text, View, type ColorValue, type LayoutChangeEvent } from 'react-native'
import { GestureDetector, usePanGesture, useTapGesture } from 'react-native-gesture-handler'
import Animated, {
  cancelAnimation,
  Extrapolation,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { StyleSheet } from 'react-native-unistyles'
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets'

import { Icon, type IconName } from './icon'
import { PressableFeedback } from './pressable-feedback'

export interface SwipeAction {
  label: string
  icon: IconName
  color: ColorValue
  /** Runs from the button or a full swipe. The row stays open until a returned promise settles. */
  onPress: () => unknown
}

interface SwipeableRowProps {
  children: ReactNode
  /** Identity of the row's data: a recycled row (FlashList) closes when it changes. */
  id?: string
  /** Revealed by swiping right: positive / quick actions. */
  leading?: SwipeAction
  /** Revealed by swiping left: destructive / secondary actions. */
  trailing?: SwipeAction
}

/** Width of an action button when the row rests open. */
const ACTION_WIDTH = 88
/**
 * A swipe must be deliberate: the finger travels this far sideways before the
 * row moves, and moving `FAIL_OFFSET_Y` vertically first gives the touch to the
 * list for good. Without the vertical limit, Android let a scroll turn into a
 * swipe mid-drag.
 */
const ACTIVE_OFFSET_X = Platform.OS === 'android' ? 24 : 14
const FAIL_OFFSET_Y = 10
/** Past the open position the row follows the finger with resistance. */
const OVERSWIPE_FRICTION = 0.6
/** A swipe past this share of the row's width runs the action on release. */
const FULL_SWIPE = 0.5
/** Without an action on a side, the row gives a little and bounces back. */
const RUBBER_LIMIT = 28
/** How far a release's velocity carries the row (seconds of travel). */
const TOSS = 0.08

// Critically damped (damping = 2·√stiffness): the row settles without
// oscillating, even when released fast or from an over-swipe.
const SPRING = { damping: 40, stiffness: 400, mass: 1, reduceMotion: ReduceMotion.System }
const ARM_SPRING = { damping: 36, stiffness: 320, mass: 1, reduceMotion: ReduceMotion.System }

/** Visible offset for a finger offset `d`. */
function track(d: number, hasLeading: boolean, hasTrailing: boolean) {
  'worklet'
  const distance = Math.abs(d)
  const hasAction = d > 0 ? hasLeading : hasTrailing
  let visible: number
  if (!hasAction) visible = RUBBER_LIMIT * (1 - 1 / (distance / RUBBER_LIMIT / 2 + 1))
  else if (distance <= ACTION_WIDTH) visible = distance
  else visible = ACTION_WIDTH + (distance - ACTION_WIDTH) * OVERSWIPE_FRICTION
  return Math.sign(d) * visible
}

/** Finger offset that `track` turns into the visible offset `x`. */
function untrack(x: number) {
  'worklet'
  const distance = Math.abs(x)
  if (distance <= ACTION_WIDTH) return x
  return Math.sign(x) * (ACTION_WIDTH + (distance - ACTION_WIDTH) / OVERSWIPE_FRICTION)
}

/** Offset of an action button from its edge for a revealed width `revealed` (see the styles). */
function buttonOffset(revealed: number, armed: number) {
  'worklet'
  const width = Math.max(0, revealed)
  const centered = Math.min(0, (width - ACTION_WIDTH) / 2)
  return interpolate(armed, [0, 1], [centered, width - ACTION_WIDTH])
}

function armHaptic(armed: boolean) {
  Haptics.impactAsync(armed ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light)
}

// Only one row is open at a time; opening another closes this one.
let openRow: { token: object; close: () => void } | null = null

function setOpenRow(token: object, close: () => void) {
  if (openRow && openRow.token !== token) openRow.close()
  openRow = { token, close }
}

function clearOpenRow(token: object) {
  if (openRow?.token === token) openRow = null
}

/**
 * Swipe actions for list rows. Swiping reveals the action; a long swipe runs it
 * on release. Swipes aren't discoverable or accessible on their own, so every
 * action is also exposed as an accessibility action and must be reachable
 * elsewhere (detail screen menu).
 */
export function SwipeableRow({ children, id, leading, trailing }: SwipeableRowProps) {
  const [token] = useState(() => ({}))
  const hasLeading = !!leading
  const hasTrailing = !!trailing

  const width = useSharedValue(0)
  /** Visible offset of the row: positive reveals `leading`. */
  const x = useSharedValue(0)
  /** Where the row rests: 0, `ACTION_WIDTH` or `-ACTION_WIDTH`. */
  const rest = useSharedValue(0)
  const start = useSharedValue(0)
  const origin = useSharedValue(0)
  const armed = useSharedValue(false)
  /** 0 → 1 as a full swipe arms: the action's label moves to the row's edge. */
  const armProgress = useSharedValue(0)
  const isOpen = useSharedValue(false)

  const onRestChange = (target: number, haptic = true) => {
    if (target !== 0) {
      if (haptic) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
      setOpenRow(token, close)
    } else {
      clearOpenRow(token)
    }
  }

  const settle = (target: number, velocity = 0) => {
    'worklet'
    const changed = rest.value !== target
    rest.value = target
    isOpen.value = target !== 0
    armed.value = false
    armProgress.value = withSpring(0, ARM_SPRING)
    x.value = withSpring(target, { ...SPRING, velocity })
    if (changed) scheduleOnRN(onRestChange, target)
  }

  const close = () => scheduleOnUI(settle, 0)

  // Dragging a row closes the open one right away, not when this one settles.
  const closeOthers = () => {
    if (openRow && openRow.token !== token) closeOpenSwipeable()
  }

  const reset = () => {
    'worklet'
    cancelAnimation(x)
    x.value = 0
    rest.value = 0
    isOpen.value = false
    armed.value = false
    armProgress.value = 0
  }

  const currentId = useRef(id)

  const run = async (action: SwipeAction) => {
    const runId = currentId.current
    try {
      await action.onPress()
    } finally {
      // Deleted rows may be recycled for another item by now.
      if (currentId.current === runId) close()
    }
  }

  const commit = (direction: number) => {
    const action = direction > 0 ? leading : trailing
    if (action) run(action)
  }

  const pan = usePanGesture({
    activeOffsetX: [-ACTIVE_OFFSET_X, ACTIVE_OFFSET_X],
    failOffsetY: [-FAIL_OFFSET_Y, FAIL_OFFSET_Y],
    onActivate: (e) => {
      'worklet'
      cancelAnimation(x)
      start.value = untrack(x.value)
      origin.value = e.translationX
      scheduleOnRN(closeOthers)
    },
    onUpdate: (e) => {
      'worklet'
      x.value = track(start.value + e.translationX - origin.value, hasLeading, hasTrailing)
      const shouldArm = width.value > 0 && Math.abs(x.value) >= width.value * FULL_SWIPE
      if (shouldArm !== armed.value) {
        armed.value = shouldArm
        armProgress.value = withSpring(shouldArm ? 1 : 0, ARM_SPRING)
        scheduleOnRN(armHaptic, shouldArm)
      }
    },
    onDeactivate: (e) => {
      'worklet'
      if (e.canceled) {
        settle(rest.value)
        return
      }
      if (armed.value) {
        const direction = Math.sign(x.value)
        rest.value = direction * ACTION_WIDTH
        isOpen.value = true
        x.value = withTiming(direction * width.value, { duration: 160, reduceMotion: ReduceMotion.System })
        scheduleOnRN(onRestChange, rest.value, false)
        scheduleOnRN(commit, direction)
        return
      }
      const projected = x.value + e.velocityX * TOSS
      const direction = Math.sign(projected)
      const hasAction = direction > 0 ? hasLeading : hasTrailing
      // From open, a swipe back past the middle closes rather than opening the other side.
      const crossesOver = rest.value !== 0 && direction !== Math.sign(rest.value)
      const opens = hasAction && !crossesOver && Math.abs(projected) > ACTION_WIDTH / 2
      settle(opens ? direction * ACTION_WIDTH : 0, e.velocityX)
    },
  })

  // While open, a tap on the row closes it instead of opening the row.
  const tap = useTapGesture({
    enabled: isOpen,
    onActivate: () => {
      'worklet'
      settle(0)
    },
  })

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }],
    pointerEvents: isOpen.value ? 'box-only' : 'auto',
  }))

  // Styles read shared values directly: Reanimated only updates a style when
  // the values it reads appear in its own closure, not in a helper's.
  const leadingPanelStyle = useAnimatedStyle(() => {
    const shown = x.value > 0
    return { opacity: shown ? 1 : 0, pointerEvents: shown ? 'auto' : 'none' }
  })
  const trailingPanelStyle = useAnimatedStyle(() => {
    const shown = x.value < 0
    return { opacity: shown ? 1 : 0, pointerEvents: shown ? 'auto' : 'none' }
  })

  // The button sits centered in the revealed strip, then sticks to the row's
  // edge once a full swipe is armed.
  const leadingButtonStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: buttonOffset(x.value, armProgress.value) }],
  }))
  const trailingButtonStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -buttonOffset(-x.value, armProgress.value) }],
  }))

  const contentStyle = useAnimatedStyle(() => {
    const reveal = interpolate(Math.abs(x.value), [16, 72], [0, 1], Extrapolation.CLAMP)
    return { opacity: reveal, transform: [{ scale: 0.7 + reveal * 0.3 }] }
  })

  // A recycled row shows another item: drop the previous item's swipe.
  useLayoutEffect(() => {
    currentId.current = id
    reset()
    // Only when the item changes; `reset` touches shared values only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const renderAction = (action: SwipeAction, direction: 1 | -1) => (
    <Animated.View
      style={[
        styles.panel,
        { backgroundColor: action.color, alignItems: direction > 0 ? 'flex-start' : 'flex-end' },
        direction > 0 ? leadingPanelStyle : trailingPanelStyle,
      ]}
    >
      <Animated.View style={[styles.action, direction > 0 ? leadingButtonStyle : trailingButtonStyle]}>
        <PressableFeedback
          onPress={() => run(action)}
          style={styles.actionButton}
          accessibilityRole="button"
          accessibilityLabel={action.label}
        >
          <Animated.View style={[styles.actionContent, contentStyle]}>
            <Icon name={action.icon} size={20} color="#ffffff" />
            <Text style={styles.actionText}>{action.label}</Text>
          </Animated.View>
        </PressableFeedback>
      </Animated.View>
    </Animated.View>
  )

  const actions = [leading, trailing].filter((a): a is SwipeAction => !!a)

  return (
    <View
      accessibilityActions={actions.map((a) => ({ name: a.label, label: a.label }))}
      onAccessibilityAction={(e) => actions.find((a) => a.label === e.nativeEvent.actionName)?.onPress()}
    >
      <GestureDetector gesture={pan} touchAction="pan-y">
        <View
          style={styles.container}
          onLayout={(e: LayoutChangeEvent) => {
            width.value = e.nativeEvent.layout.width
          }}
        >
          {leading ? renderAction(leading, 1) : null}
          {trailing ? renderAction(trailing, -1) : null}
          <GestureDetector gesture={tap} touchAction="pan-y">
            {/* Opaque, so a row dimmed by its press highlight (iOS) blends with
                the page instead of showing the actions underneath. */}
            <Animated.View style={[styles.row, rowStyle]}>{children}</Animated.View>
          </GestureDetector>
        </View>
      </GestureDetector>
    </View>
  )
}

/** Closes whichever row is open (call on scroll). */
export function closeOpenSwipeable() {
  openRow?.close()
  openRow = null
}

const styles = StyleSheet.create((theme) => ({
  container: {
    overflow: 'hidden',
  },
  row: {
    backgroundColor: theme.colors.background,
  },
  panel: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
  },
  action: {
    width: ACTION_WIDTH,
    height: '100%',
  },
  actionButton: {
    flex: 1,
  },
  actionContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing(1),
  },
  actionText: {
    ...theme.type.meta,
    fontWeight: '600',
    color: '#ffffff',
  },
}))
