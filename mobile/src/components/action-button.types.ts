import type { ButtonVariant } from '@expo/ui'

export interface ActionButtonProps {
  label: string
  onPress: () => void
  variant?: ButtonVariant
  disabled?: boolean
  /** Shown instead of the label while an action runs; also disables the button. */
  busyLabel?: string
  busy?: boolean
}
