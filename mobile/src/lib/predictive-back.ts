import { requireOptionalNativeModule } from 'expo'
import { useNavigationContainerRef } from 'expo-router'
import { useEffect } from 'react'
// The one place that registers BackHandler listeners directly.
// eslint-disable-next-line no-restricted-imports
import { AppState, BackHandler, Platform } from 'react-native'

interface PredictiveBackModule {
  setHandlesBack(handles: boolean): Promise<boolean>
}

// Local module in `modules/predictive-back` (Android only).
const native = Platform.OS === 'android' ? requireOptionalNativeModule<PredictiveBackModule>('PredictiveBack') : null

/*
 * Android plays its predictive back-to-home animation only when the app
 * doesn't intercept back. React Native intercepts it always (to forward it to
 * JS), so the app tells native when it does have somewhere to go back to: a
 * screen to pop, or a custom back listener (menu, overlay). Otherwise the
 * system takes the back press and animates it.
 */
let canGoBack = false
let listeners = 0
let applied: boolean | undefined

function sync() {
  const handles = canGoBack || listeners > 0
  if (!native || handles === applied) return
  applied = handles
  native.setHandlesBack(handles).catch(() => {
    applied = undefined
  })
}

/**
 * Use instead of `BackHandler.addEventListener`: while registered, back stays
 * with the app instead of going to the system's back-to-home animation.
 */
export function addBackListener(handler: () => boolean) {
  const sub = BackHandler.addEventListener('hardwareBackPress', handler)
  listeners += 1
  sync()
  let removed = false
  return {
    remove() {
      if (removed) return
      removed = true
      sub.remove()
      listeners -= 1
      sync()
    },
  }
}

/** Mount once, in the root layout: follows navigation to know when back has somewhere to go. */
export function usePredictiveBack() {
  const ref = useNavigationContainerRef()

  useEffect(() => {
    if (!native) return
    const update = () => {
      canGoBack = ref.isReady() && ref.canGoBack()
      sync()
    }
    update()
    const unsubscribe = ref.addListener('state', update)
    // The native callback belongs to the activity; re-apply if it was recreated.
    const appState = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return
      applied = undefined
      update()
    })
    return () => {
      unsubscribe()
      appState.remove()
    }
  }, [ref])
}
