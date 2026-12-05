import type { ReactNode } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { StyleSheet } from 'react-native-unistyles'

import { KeyboardAwareScrollViewComponent } from './animated-scroll-view'

interface FormSheetProps {
  /** Usually a `SheetHeader`. */
  header: ReactNode
  /** Extends the default content padding and gap. */
  contentStyle?: StyleProp<ViewStyle>
  children: ReactNode
}

/**
 * Layout for form sheets (new item, edit field, maintenance…): a header, then a
 * scroll view that keeps the focused field above the keyboard.
 */
export function FormSheet({ header, contentStyle, children }: FormSheetProps) {
  return (
    <View style={styles.root}>
      {header}
      {/* Not a plain ScrollView: that one gets scrolled up under the header when
          an autofocused field opens the keyboard (iOS). */}
      <KeyboardAwareScrollView
        ScrollViewComponent={KeyboardAwareScrollViewComponent}
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        style={styles.scroll}
        contentContainerStyle={[styles.content, contentStyle]}
      >
        {children}
      </KeyboardAwareScrollView>
    </View>
  )
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  scroll: {
    flex: 1,
  },
  content: {
    gap: theme.spacing(5),
    padding: theme.spacing(4),
    paddingBottom: theme.spacing(10),
  },
}))
