import type { RefObject } from 'react'
import { useBarcodeScanner } from 'react-native-vision-camera-barcode-scanner'
import { CommonResolutions, useFrameOutput, type CameraRef, type Point } from 'react-native-vision-camera'
import { scheduleOnRN } from 'react-native-worklets'

import type { ScannedCode } from './use-code-scanner.types'

const FORMATS = ['qr-code', 'data-matrix', 'ean-13', 'ean-8', 'upc-a', 'upc-e', 'code-128'] as const

/** ML Kit's rotation for a frame, from VisionCamera's orientation (CameraX `rotationDegrees`). */
const ROTATION = { up: 0, left: 90, down: 180, right: 270 } as const

/**
 * Camera output that reports the codes it sees and where (Android: ML Kit).
 *
 * Scans in a frame processor rather than the barcode scanner's own output,
 * because only a Frame can map ML Kit's coordinates back to the camera: ML
 * Kit reports points in the upright image, so they're turned back into the
 * frame's buffer, then into camera sensor coordinates (in the worklet), and
 * finally into preview view coordinates (on the JS thread).
 */
export function useCodeScanner(camera: RefObject<CameraRef | null>, onCodes: (codes: ScannedCode[]) => void) {
  const scanner = useBarcodeScanner({ barcodeFormats: [...FORMATS] })

  const deliver = (codes: { value: string; points: Point[] }[]) => {
    const view = camera.current
    onCodes(
      codes.map((c) => {
        let corners: Point[] = []
        try {
          if (view) corners = c.points.map((p) => view.convertCameraPointToViewPoint(p))
        } catch {
          // The preview isn't ready yet: report the code without a position.
        }
        return { value: c.value, corners }
      }),
    )
  }

  return useFrameOutput({
    pixelFormat: 'yuv',
    targetResolution: CommonResolutions.HD_16_9,
    onFrame(frame) {
      'worklet'
      try {
        const barcodes = scanner.scanCodes(frame)
        if (!barcodes.length) return
        const w = frame.width
        const h = frame.height
        const rotation = ROTATION[frame.orientation]
        const codes: { value: string; points: Point[] }[] = []
        for (const b of barcodes) {
          if (!b.rawValue) continue
          const points = b.cornerPoints.map((p) => {
            // Upright image → buffer (undo ML Kit's clockwise rotation).
            const buffer =
              rotation === 90
                ? { x: p.y, y: h - p.x }
                : rotation === 180
                  ? { x: w - p.x, y: h - p.y }
                  : rotation === 270
                    ? { x: w - p.y, y: p.x }
                    : p
            return frame.convertFramePointToCameraPoint(buffer)
          })
          codes.push({ value: b.rawValue, points })
        }
        if (codes.length) scheduleOnRN(deliver, codes)
      } finally {
        frame.dispose()
      }
    },
  })
}
