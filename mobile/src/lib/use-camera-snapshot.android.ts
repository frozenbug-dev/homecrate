import type { RefObject } from 'react'
import type { Image } from 'react-native-nitro-image'
import type { CameraDevice, CameraOutput, CameraRef } from 'react-native-vision-camera'

const NO_OUTPUTS: CameraOutput[] = []

/** A still of what the camera shows, to freeze the picture on (Android: a snapshot of the preview). */
export function useCameraSnapshot(camera: RefObject<CameraRef | null>, _device: CameraDevice | undefined) {
  const take = async (): Promise<Image> => {
    if (!camera.current) throw new Error('The camera isn’t ready yet.')
    return camera.current.takeSnapshot()
  }
  return { outputs: NO_OUTPUTS, take }
}
