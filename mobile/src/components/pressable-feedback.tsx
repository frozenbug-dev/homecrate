import { Platform, type StyleProp, type ViewStyle } from 'react-native'
import { Touchable, type TouchableProps } from 'react-native-gesture-handler'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useUnistyles, withUnistyles } from 'react-native-unistyles'

// Gesture Handler's Touchable is recognized by the native gesture system, so a
// scroll that starts on it cancels the press instead of flashing feedback.
// It renders its own native button, which Unistyles doesn't swap: withUnistyles
// re-renders it when theme-dependent styles change.
const AnimatedTouchable = Animated.createAnimatedComponent(withUnistyles(Touchable))

interface PressableFeedbackProps extends Omit<TouchableProps, 'style'> {
  style?: StyleProp<ViewStyle>
  /**
   * iOS feedback: `highlight` dims (list rows), `scale` shrinks slightly (cards, buttons).
   * Android always uses the Material ripple.
   */
  feedback?: 'highlight' | 'scale'
  /** Icon buttons: ripple without bounds on Android. */
  borderless?: boolean
}

/** Platform touch feedback: Material ripple on Android, highlight or press-scale on iOS. */
export function PressableFeedback({
  style,
  feedback = 'highlight',
  borderless = false,
  accessible = true,
  onPressIn,
  onPressOut,
  ...props
}: PressableFeedbackProps) {
  const { theme } = useUnistyles()
  const reducedMotion = useReducedMotion()
  const pressed = useSharedValue(0)

  const animatedStyle = useAnimatedStyle(() => {
    if (Platform.OS !== 'ios') return {}
    if (feedback === 'scale') return { transform: [{ scale: 1 - pressed.value * 0.03 }] }
    return { opacity: 1 - pressed.value * 0.45 }
  })

  return (
    <AnimatedTouchable
      {...props}
      accessible={accessible}
      androidRipple={{ color: theme.colors.ripple, borderless, foreground: true }}
      // A quick tap inside a scroll view is reported late; hold press-out so
      // the press-in animation still plays.
      immediatePressOut={false}
      onPressIn={(e) => {
        pressed.value = reducedMotion ? 1 : withTiming(1, { duration: 80 })
        onPressIn?.(e)
      }}
      onPressOut={(e) => {
        pressed.value = reducedMotion
          ? 0
          : feedback === 'scale'
            ? withSpring(0, { damping: 15, stiffness: 300 })
            : withTiming(0, { duration: 200 })
        onPressOut?.(e)
      }}
      style={[style, animatedStyle]}
    />
  )
}
