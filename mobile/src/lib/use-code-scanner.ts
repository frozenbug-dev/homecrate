import type { RefObject } from 'react'
import { isScannedCode, useObjectOutput, type CameraRef, type Point } from 'react-native-vision-camera'

import type { ScannedCode } from './use-code-scanner.types'

export type { ScannedCode } from './use-code-scanner.types'

/**
 * Camera output that reports the codes it sees and where (iOS: AVFoundation
 * via VisionCamera's object output; UPC-A arrives as EAN-13 with a leading 0).
 */
export function useCodeScanner(camera: RefObject<CameraRef | null>, onCodes: (codes: ScannedCode[]) => void) {
  return useObjectOutput({
    types: ['qr', 'data-matrix', 'ean-13', 'ean-8', 'upc-e', 'code-128'],
    onObjectsScanned: (objects) => {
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
      if (codes.length) onCodes(codes)
    },
  })
}
