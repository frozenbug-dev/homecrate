import { useState } from 'react'
import { useUnistyles } from 'react-native-unistyles'

/**
 * Pull-to-refresh state that only reflects refreshes the user started.
 *
 * Binding `refreshing` to a query's background refetches makes iOS show the
 * spinner programmatically, and under a large title UIKit then never removes
 * the space it pushed the list down by.
 *
 * Returns themed `RefreshControl` props: spread them onto it.
 */
export function usePullToRefresh(refetch: () => Promise<unknown>) {
  const { theme } = useUnistyles()
  const [refreshing, setRefreshing] = useState(false)
  const onRefresh = () => {
    setRefreshing(true)
    refetch().finally(() => setRefreshing(false))
  }
  return {
    refreshing,
    onRefresh,
    colors: [theme.colors.primary],
    tintColor: theme.colors.textMuted,
    progressBackgroundColor: theme.colors.elevated,
  }
}
