import type { RefObject } from 'react'
import type { Image } from 'react-native-nitro-image'
import { CommonResolutions, usePhotoOutput, type CameraDevice, type CameraRef } from 'react-native-vision-camera'

/**
 * A still of what the camera shows, to freeze the picture on. On iOS the
 * preview can't be snapshotted (VisionCamera's `takeSnapshot` is Android
 * only), so this captures a small, silent, fast photo instead: add `outputs`
 * to the Camera.
 */
export function useCameraSnapshot(_camera: RefObject<CameraRef | null>, device: CameraDevice | undefined) {
  const photoOutput = usePhotoOutput({
    targetResolution: CommonResolutions.HD_16_9,
    containerFormat: 'jpeg',
    qualityPrioritization: device?.supportsSpeedQualityPrioritization ? 'speed' : 'balanced',
  })

  const take = async (): Promise<Image> => {
    const photo = await photoOutput.capturePhoto({ enableShutterSound: false }, {})
    try {
      return await photo.toImageAsync()
    } finally {
      photo.dispose()
    }
  }

  return { outputs: [photoOutput], take }
}
