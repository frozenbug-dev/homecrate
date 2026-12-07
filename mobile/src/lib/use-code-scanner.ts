import { type RefObject, useRef } from 'react'
import {
  isScannedCode,
  useObjectOutput,
  type CameraRef,
  type Point,
  type ScannedObjectType,
} from 'react-native-vision-camera'

import type { ScannedCode } from './use-code-scanner.types'

export type { ScannedCode } from './use-code-scanner.types'

/** Kept stable: the object output is recreated (and the session reconfigured) when it changes. */
const TYPES: ScannedObjectType[] = ['qr', 'data-matrix', 'ean-13', 'ean-8', 'upc-e', 'code-128']

/**
 * AVFoundation reports codes on every frame (60 fps here). The frame springs
 * between sightings, so a dozen updates a second is plenty and keeps the JS
 * thread free.
 */
const INTERVAL_MS = 80

/**
 * Camera output that reports the codes it sees and where (iOS: AVFoundation
 * via VisionCamera's object output; UPC-A arrives as EAN-13 with a leading 0).
 */
export function useCodeScanner(camera: RefObject<CameraRef | null>, onCodes: (codes: ScannedCode[]) => void) {
  const last = useRef(0)
  return useObjectOutput({
    types: TYPES,
    onObjectsScanned: (objects) => {
      const now = Date.now()
      if (now - last.current < INTERVAL_MS) return
      const view = camera.current
      const codes: ScannedCode[] = []
      for (const object of objects) {
        if (!isScannedCode(object) || !object.value) continue
        let corners: Point[] = []
        try {
          const converted = view?.convertScannedObjectCoordinatesToViewCoordinates(object)
          if (converted && isScannedCode(converted)) corners = converted.cornerPoints
        } catch {
          // The preview isn't ready yet: report the code without a position.
        }
        codes.push({ value: object.value, corners })
      }
      if (!codes.length) return
      last.current = now
      onCodes(codes)
    },
  })
}
