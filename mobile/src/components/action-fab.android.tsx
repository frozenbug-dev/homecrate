import { useFocusEffect } from 'expo-router'
import { useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { Touchable } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  interpolateColor,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { StyleSheet, useUnistyles } from 'react-native-unistyles'

import { addBackListener } from '@/lib/predictive-back'

import { type FabAction, useFabActions } from './action-fab.shared'
import { Icon } from './icon'
import { PressableFeedback } from './pressable-feedback'

/** Space to leave at the bottom of lists so the FAB never covers the last row. */
export const FAB_SPACE = 88

// Critically damped (damping = 2 · √(stiffness · mass)): quick, and settles
// without overshooting. `mass` must be set: Reanimated's default (4) makes
// springs slow and bouncy.
const SPRING = { stiffness: 1400, damping: 75, mass: 1 }
/** The FAB is a rounded square at rest and turns into a circle while open. */
const FAB_RADIUS = { closed: 16, open: 28 }

/** Delay between menu items: in from the FAB upwards, out from the top down. */
const STAGGER = 20
/** How long one pill takes to grow out, and when (and how fast) its content follows. */
const GROW_MS = 220
const CONTENT_DELAY = 50
const CONTENT_MS = 140
/** How long one item takes to fade away when closing. */
const FADE_OUT_MS = 100
const SCRIM_MS = 150
const EASE_OUT = Easing.bezierFn(0.2, 0, 0, 1)

/**
 * Material 3 (Expressive) FAB menu, animated like Google Calendar's: the
 * pills grow sideways out of their right edge (in line with the FAB), nearest
 * first, their labels fading in unscaled; the FAB rounds into a close button
 * over a scrim. Tap the scrim or press back to close.
 *
 * The menu stays mounted and every animation starts on the UI thread right
 * from the press, so opening doesn't wait for React to mount the menu (which
 * took ~50–80 ms in development builds).
 */
export function ActionFab() {
  const { theme } = useUnistyles()
  const reducedMotion = useReducedMotion()
  const actions = useFabActions()
  const [open, setOpen] = useState(false)

  /** 0 → 1: the FAB's corners and icon. */
  const fab = useSharedValue(0)
  /** Opening timeline, in ms: drives each pill and label with its stagger. */
  const opening = useSharedValue(0)
  /** Closing timeline, in ms: fades the items out, top first. */
  const closing = useSharedValue(0)
  /** 0 → 1: the scrim. */
  const scrim = useSharedValue(0)

  const openTotal = (actions.length - 1) * STAGGER + CONTENT_DELAY + Math.max(GROW_MS, CONTENT_MS)
  const closeTotal = (actions.length - 1) * STAGGER + FADE_OUT_MS

  const animate = (toOpen: boolean) => {
    const target = toOpen ? 1 : 0
    fab.value = reducedMotion ? target : withSpring(target, SPRING)
    scrim.value = reducedMotion ? target : withTiming(target, { duration: SCRIM_MS })
    closing.value = 0
    if (toOpen) {
      opening.value = 0
      opening.value = reducedMotion ? openTotal : withTiming(openTotal, { duration: openTotal, easing: Easing.linear })
    } else {
      closing.value = reducedMotion
        ? closeTotal
        : withTiming(closeTotal, { duration: closeTotal, easing: Easing.linear })
    }
  }

  // Tracked in a ref too: the focus effect's cleanup also closes, and closing
  // twice would restart the closing animation.
  const isOpen = useRef(false)
  const setMenu = (next: boolean) => {
    if (isOpen.current === next) return
    isOpen.current = next
    animate(next)
    setOpen(next)
  }
  const toggle = () => setMenu(!isOpen.current)
  const close = () => setMenu(false)

  // Back closes the menu first; leaving the screen closes it too.
  // (The React Compiler memoizes this callback, so it re-runs only when `open` changes.)
  useFocusEffect(() => {
    if (!open) return
    const sub = addBackListener(() => {
      close()
      return true
    })
    return () => {
      sub.remove()
      close()
    }
  })

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${fab.value * 45}deg` }],
  }))
  // The FAB's corners round into a circle as it opens, and back.
  const fabStyle = useAnimatedStyle(() => ({
    borderRadius: FAB_RADIUS.closed + (FAB_RADIUS.open - FAB_RADIUS.closed) * fab.value,
  }))
  const scrimColor = theme.colors.scrim
  const scrimStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(scrim.value, [0, 1], ['rgba(0, 0, 0, 0)', scrimColor]),
  }))

  return (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, scrimStyle]} pointerEvents={open ? 'auto' : 'none'}>
        <Touchable
          style={StyleSheet.absoluteFill}
          accessible={open}
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close menu"
        />
      </Animated.View>

      <View style={styles.anchor} pointerEvents="box-none">
        <View
          style={styles.menu}
          accessibilityRole="menu"
          pointerEvents={open ? 'box-none' : 'none'}
          importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
        >
          {actions.map((a, i) => (
            <MenuItem
              key={a.key}
              action={a}
              // Nearest the FAB (last) grows in first; the top one leaves first.
              inDelay={(actions.length - 1 - i) * STAGGER}
              outDelay={i * STAGGER}
              opening={opening}
              closing={closing}
              onPress={() => {
                close()
                a.onPress()
              }}
            />
          ))}
        </View>

        {/* The shape lives on this wrapper so its corners can animate; it clips the ripple. */}
        <Animated.View style={[styles.fab, fabStyle]}>
          <PressableFeedback
            onPress={toggle}
            style={styles.fabButton}
            accessibilityRole="button"
            accessibilityLabel={open ? 'Close menu' : 'Add or scan'}
            accessibilityState={{ expanded: open }}
          >
            <Animated.View style={iconStyle}>
              <Icon name={{ ios: 'plus', android: 'add' }} size={28} color={theme.colors.onPrimary} />
            </Animated.View>
          </PressableFeedback>
        </Animated.View>
      </View>
    </>
  )
}

function MenuItem({
  action,
  inDelay,
  outDelay,
  opening,
  closing,
  onPress,
}: {
  action: FabAction
  inDelay: number
  outDelay: number
  opening: SharedValue<number>
  closing: SharedValue<number>
  onPress: () => void
}) {
  const { theme } = useUnistyles()

  // Closed (or closing): hidden by `closing`; it's 0 while opening and open.
  const itemStyle = useAnimatedStyle(() => ({
    opacity: interpolate(closing.value, [outDelay, outDelay + FADE_OUT_MS], [1, 0], Extrapolation.CLAMP),
  }))
  // Only the pill stretches, out of its right edge.
  const pillStyle = useAnimatedStyle(() => {
    const t = interpolate(opening.value, [inDelay, inDelay + GROW_MS], [0, 1], Extrapolation.CLAMP)
    return { transform: [{ scaleX: EASE_OUT(t) }] }
  })
  // The icon and label don't scale: they fade in after the pill, sliding in a little.
  const contentStyle = useAnimatedStyle(() => {
    const start = inDelay + CONTENT_DELAY
    const t = interpolate(opening.value, [start, start + CONTENT_MS], [0, 1], Extrapolation.CLAMP)
    return { opacity: t, transform: [{ translateX: 12 * (1 - EASE_OUT(t)) }] }
  })

  return (
    <Animated.View style={itemStyle}>
      <Animated.View style={[styles.itemPill, pillStyle]} />
      <PressableFeedback
        onPress={onPress}
        style={styles.item}
        accessibilityRole="menuitem"
        accessibilityLabel={action.label}
      >
        <Animated.View style={[styles.itemContent, contentStyle]}>
          <Icon name={action.icon} size={22} color={theme.colors.onPrimaryContainer} />
          <Text style={styles.itemText}>{action.label}</Text>
        </Animated.View>
      </PressableFeedback>
    </Animated.View>
  )
}

const styles = StyleSheet.create((theme) => ({
  anchor: {
    position: 'absolute',
    right: theme.spacing(4),
    bottom: theme.spacing(4),
    alignItems: 'flex-end',
    gap: theme.spacing(3),
  },
  menu: {
    alignItems: 'flex-end',
    gap: theme.spacing(2),
  },
  // The pill behind an item's content; grows from its right edge, in line with the FAB.
  itemPill: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 28,
    backgroundColor: theme.colors.primaryContainer,
    // No elevation: on Android it also reorders siblings (the pill would cover
    // its content), and the scrim already sets the menu apart.
    transformOrigin: 'right center',
  },
  item: {
    height: 56,
    paddingLeft: theme.spacing(5),
    paddingRight: theme.spacing(6),
    justifyContent: 'center',
    borderRadius: 28,
    overflow: 'hidden',
  },
  itemContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing(3),
  },
  itemText: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.onPrimaryContainer,
  },
  fab: {
    width: 56,
    height: 56,
    borderRadius: FAB_RADIUS.closed,
    backgroundColor: theme.colors.primary,
    overflow: 'hidden',
    elevation: 6,
  },
  fabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
}))
