import type { ComponentProps } from 'react'
import { ScrollView } from 'react-native-gesture-handler'
import type { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import Animated from 'react-native-reanimated'

/**
 * Gesture Handler's ScrollView driven by Reanimated: use it where an animated
 * scroll view is needed (scroll handlers, keyboard-controller's
 * `ScrollViewComponent`), so touchables inside still cancel when a scroll starts.
 */
export const AnimatedScrollView = Animated.createAnimatedComponent(ScrollView)

/**
 * `AnimatedScrollView` typed for `KeyboardAwareScrollView`'s `ScrollViewComponent`.
 * Its type asks for a `forwardRef` component; Gesture Handler's takes `ref` as a
 * prop (React 19), which works the same at runtime.
 */
export const KeyboardAwareScrollViewComponent = AnimatedScrollView as unknown as NonNullable<
  ComponentProps<typeof KeyboardAwareScrollView>['ScrollViewComponent']
>
