import type { Point } from 'react-native-vision-camera'

/** A code the camera sees: its text and outline, in the camera preview's coordinates. */
export interface ScannedCode {
  value: string
  /** Corner points in view coordinates; empty when the position isn't known. */
  corners: Point[]
}
