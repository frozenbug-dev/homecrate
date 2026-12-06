import { BlurView } from 'expo-blur'
import * as Haptics from 'expo-haptics'
import { useIsFocused, useNavigation, useRouter } from 'expo-router'
import { type ComponentType, useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Platform,
  type StyleProp,
  Text,
  View,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import { NitroImage as NitroImageUntyped, type Image as NitroImageData } from 'react-native-nitro-image'
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { StyleSheet, useUnistyles } from 'react-native-unistyles'
import { Camera, type CameraRef, type Constraint, useCameraPermission } from 'react-native-vision-camera'
import { scheduleOnRN } from 'react-native-worklets'

import { ActionButton } from '@/components/action-button'
import {
  CAMERA_ACCENT,
  FocusIndicator,
  LensPicker,
  onCameraError,
  useBackCamera,
  useCameraControls,
} from '@/components/camera-controls'
import { EntityThumb } from '@/components/entity-thumb'
import { Icon, icons, type IconName } from '@/components/icon'
import { PressableFeedback } from '@/components/pressable-feedback'
import { ScanFrame, useScanFrame } from '@/components/scan-frame'
import type { EntitySummary } from '@/lib/api/api'
import { usePatchAnyEntity } from '@/lib/api/mutations'
import { useSession } from '@/lib/auth/session'
import { pluralize } from '@/lib/format'
import { parseScan, resolveScan, type ProductInfo, type ScanResult } from '@/lib/scan'
import { useCodeScanner } from '@/lib/use-code-scanner'
import type { ScannedCode } from '@/lib/use-code-scanner.types'
import { useSheets } from '@/lib/use-sheets'

type Mode = 'find' | 'move'

const MODES: { value: Mode; label: string }[] = [
  { value: 'find', label: 'Find' },
  { value: 'move', label: 'Move' },
]
/** Mode switcher: width of one tab and the inset around them. */
const TAB_WIDTH = 88
const TAB_PADDING = 4
/** A horizontal swipe this long (or this fast) switches mode. */
const SWITCH_DISTANCE = 50
const SWITCH_VELOCITY = 500

/**
 * Locking the stream to 60 fps caps auto-exposure at 1/60 s, so codes stay
 * sharp while the phone moves. Scanning doesn't need full resolution, so a
 * binned (brighter, lower-res) format is fine.
 */
const CONSTRAINTS: Constraint[] = [{ fps: 60 }]

/** Height of the controls under the camera (lenses, shutter, modes), which the frame stays above. */
const BOTTOM_UI = 240
/** A code seen this recently counts as in view when the shutter is pressed. */
const FRESH_MS = 400
/** Otherwise, how long to wait for one before giving up. */
const WAIT_MS = 1000
/** How long a notice stays up. */
const NOTICE_MS = 3000

// The package's own prop type doesn't resolve with this nitro-modules version.
const FrozenImage = NitroImageUntyped as unknown as ComponentType<{
  image: NitroImageData
  resizeMode?: 'cover'
  style?: StyleProp<ViewStyle>
}>

type Notice = { text: string; tone: 'info' | 'success' | 'error' }

/**
 * Scanner, like Lens: the frame follows any code in view, and the shutter
 * captures it. The picture freezes on the code while it's looked up.
 * Find: a Homecrate label (QR with the item/place link or asset ID) opens a
 * sheet to go to it; a product barcode looks the product up to add it.
 * Move: capture where things are going, then each thing to move there.
 */
export default function ScanScreen() {
  const router = useRouter()
  const isFocused = useIsFocused()
  const { api } = useSession()
  const sheets = useSheets()
  const patch = usePatchAnyEntity()
  const { hasPermission, requestPermission } = useCameraPermission()
  const device = useBackCamera()
  const camera = useRef<CameraRef>(null)
  const controls = useCameraControls(device, camera)
  const window = useWindowDimensions()
  // The idle frame: a square centred in the space above the controls, with
  // room for the hint under it.
  const frameSize = Math.min(window.width - 96, 280)
  const idleFrame = {
    x: (window.width - frameSize) / 2,
    y: (window.height - BOTTOM_UI - frameSize) / 2 - 24,
    width: frameSize,
    height: frameSize,
  }
  const scanFrame = useScanFrame(idleFrame, window)
  // A steady light helps with labels in dark cupboards; flash would only fire once.
  const [torch, setTorch] = useState(false)

  const [mode, setMode] = useState<Mode>('find')
  /** The picture, frozen when the shutter is pressed. */
  const [frozen, setFrozen] = useState<NitroImageData | null>(null)
  const [capturing, setCapturing] = useState(false)
  const [busy, setBusy] = useState(false)
  /** The result sheet is up, over the frozen scanner. */
  const [sheetOpen, setSheetOpen] = useState(false)
  const sheetOpenRef = useRef(false)
  const [target, setTarget] = useState<EntitySummary | null>(null)
  const [movedCount, setMovedCount] = useState(0)
  const [notice, setNotice] = useState<Notice | null>(null)
  const busyRef = useRef(false)
  /** The last code the camera saw, and when. */
  const seen = useRef<{ code: ScannedCode; at: number } | null>(null)
  /** Set while the shutter waits for a code to come into view. */
  const waiter = useRef<((code: ScannedCode) => void) | null>(null)
  // Read the current mode and destination through a ref: lookups finish after
  // renders that may have changed them.
  const latest = useRef({ mode, target })
  useEffect(() => {
    latest.current = { mode, target }
  }, [mode, target])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])

  const scanner = useCodeScanner(camera, (codes) => {
    const code = codes[0]
    seen.current = { code, at: Date.now() }
    scanFrame.track(code.corners)
    const resolve = waiter.current
    if (resolve) {
      waiter.current = null
      resolve(code)
    }
  })

  /** The code in view: the one just seen, or the next one within `WAIT_MS`. */
  const codeInView = () =>
    new Promise<ScannedCode | null>((resolve) => {
      const recent = seen.current
      if (recent && Date.now() - recent.at < FRESH_MS) {
        resolve(recent.code)
        return
      }
      const timer = setTimeout(() => {
        waiter.current = null
        resolve(null)
      }, WAIT_MS)
      waiter.current = (code) => {
        clearTimeout(timer)
        resolve(code)
      }
    })

  const unfreeze = () => {
    setFrozen(null)
    scanFrame.resume()
  }

  const capture = async () => {
    if (capturing || busyRef.current) return
    setCapturing(true)
    setNotice(null)
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    const snapshot = await camera.current?.takeSnapshot().catch(() => null)
    setFrozen(snapshot ?? null)
    const code = await codeInView()
    setCapturing(false)
    if (!code) {
      unfreeze()
      setNotice({ text: 'No code found. Move closer and try again.', tone: 'error' })
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
      return
    }
    // The frame stays on the code, over the frozen picture.
    scanFrame.track(code.corners)
    scanFrame.hold()
    await lookUp(code.value)
  }

  const lookUp = async (raw: string) => {
    if (!api || busyRef.current) return
    const { mode, target } = latest.current
    busyRef.current = true
    setBusy(true)
    try {
      const resolved = await resolveScan(api, parseScan(raw))
      if (mode === 'find') {
        Haptics.notificationAsync(
          resolved.kind === 'not-found'
            ? Haptics.NotificationFeedbackType.Warning
            : Haptics.NotificationFeedbackType.Success,
        )
        showResult(resolved)
        return
      }
      await move(resolved, target)
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Couldn’t look that up.'
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      if (mode === 'find') showResult({ kind: 'not-found', value: raw, message })
      else setNotice({ text: message, tone: 'error' })
    } finally {
      busyRef.current = false
      setBusy(false)
      // Move results are notices over the camera: back to live straight away.
      if (mode === 'move') unfreeze()
    }
  }

  /** Opens the result sheet; the scanner stays frozen under it until it closes. */
  const showResult = (result: ScanResult) => {
    sheetOpenRef.current = true
    setSheetOpen(true)
    sheets.scanResult({ result, onOpen: openEntity, onAdd: addProduct })
  }

  const move = async (resolved: ScanResult, target: EntitySummary | null) => {
    if (resolved.kind !== 'entity') {
      setNotice({
        text: resolved.kind === 'product' ? 'That’s a product barcode, not a Homecrate label.' : resolved.message,
        tone: 'error',
      })
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
      return
    }
    const entity = resolved.entity
    if (!target) {
      setTarget(entity)
      setMovedCount(0)
      setNotice({ text: `Moving into ${entity.name}. Now scan things to move.`, tone: 'success' })
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      return
    }
    if (entity.id === target.id) return
    if (entity.parent?.id === target.id) {
      setNotice({ text: `${entity.name} is already in ${target.name}.`, tone: 'info' })
      Haptics.selectionAsync()
      return
    }
    try {
      await patch.mutateAsync({ id: entity.id!, patch: { parentId: target.id } })
      setMovedCount((n) => n + 1)
      setNotice({ text: `Moved ${entity.name} into ${target.name}.`, tone: 'success' })
    } catch {
      setNotice({ text: `Couldn’t move ${entity.name}.`, tone: 'error' })
    }
  }

  // A typed code is looked up once the scanner is back in front: opening the
  // result sheet while the editor is still closing gets it dismissed at once.
  const typed = useRef<string | null>(null)
  // Only when the scanner comes back to the front (not on every render while
  // focused, as `useFocusEffect` would with a changing callback, which
  // unfroze the picture as soon as the result sheet opened).
  const navigation = useNavigation()
  const onFocus = useEffectEvent(() => {
    // Back from the result sheet: live again.
    if (sheetOpenRef.current) {
      sheetOpenRef.current = false
      setSheetOpen(false)
      unfreeze()
    }
    const code = typed.current
    typed.current = null
    if (code) void lookUp(code)
  })
  useEffect(() => navigation.addListener('focus', () => onFocus()), [navigation])

  const typeCode = () =>
    sheets.editText({
      title: 'Enter a code',
      value: '',
      placeholder: 'Asset ID (000-123), barcode or label link',
      onSave: (v) => {
        typed.current = v.trim() || null
      },
    })

  const switchMode = (next: Mode) => {
    if (next === mode) return
    Haptics.selectionAsync()
    setMode(next)
    setNotice(null)
  }

  // The result sheet has closed itself by now; close the scanner too.
  const leaveTo = (navigate: () => void) => {
    sheetOpenRef.current = false
    router.back()
    navigate()
  }

  const openEntity = (e: EntitySummary) =>
    leaveTo(() =>
      router.push({
        pathname: e.entityType?.isLocation ? '/place/[id]' : '/item/[id]',
        params: { id: e.id!, name: e.name },
      }),
    )

  const addProduct = (code: string, p: ProductInfo | undefined) =>
    leaveTo(() =>
      router.push({
        pathname: '/new-item',
        params: {
          name: p?.name ?? '',
          description: p?.description ?? '',
          manufacturer: p?.manufacturer ?? '',
          modelNumber: p?.modelNumber ?? '',
          imageUrl: p?.image ?? '',
          barcode: code,
        },
      }),
    )

  const hint =
    mode === 'find'
      ? 'Point at a Homecrate label or a product barcode'
      : target
        ? `Scan things to move into ${target.name}`
        : 'First scan where things are going'

  // The hint makes way while the frame is on a code.
  const hintStyle = useAnimatedStyle(() => ({ opacity: 1 - scanFrame.locked.value }))

  // Swipe sideways anywhere to switch mode, like the Camera app.
  const modeIndex = MODES.findIndex((m) => m.value === mode)
  const swipe = usePanGesture({
    enabled: !frozen,
    activeOffsetX: [-20, 20],
    failOffsetY: [-20, 20],
    onDeactivate: (e) => {
      'worklet'
      const next =
        e.translationX < -SWITCH_DISTANCE || e.velocityX < -SWITCH_VELOCITY
          ? modeIndex + 1
          : e.translationX > SWITCH_DISTANCE || e.velocityX > SWITCH_VELOCITY
            ? modeIndex - 1
            : modeIndex
      if (next !== modeIndex && next >= 0 && next < MODES.length) scheduleOnRN(switchMode, MODES[next].value)
    },
  })

  const canScan = hasPermission && !!device

  return (
    <GestureDetector gesture={swipe}>
      <View style={styles.root}>
        {/* Stays on under the result sheet, so going back to live is instant. */}
        {canScan && (isFocused || sheetOpen) ? (
          <GestureDetector gesture={controls.gesture}>
            <View style={StyleSheet.absoluteFill}>
              <Camera
                ref={camera}
                style={StyleSheet.absoluteFill}
                device={device}
                outputs={[scanner]}
                constraints={CONSTRAINTS}
                zoom={controls.zoom}
                onError={onCameraError}
                torchMode={torch && device.hasTorch ? 'on' : 'off'}
                isActive
              />
              <FocusIndicator controls={controls} />
            </View>
          </GestureDetector>
        ) : null}

        {frozen ? (
          <Animated.View style={StyleSheet.absoluteFill} exiting={FadeOut.duration(150)}>
            <FrozenImage image={frozen} resizeMode="cover" style={StyleSheet.absoluteFill} />
          </Animated.View>
        ) : null}

        {canScan ? <ScanFrame frame={scanFrame} /> : null}

        {canScan ? (
          <Animated.Text
            style={[styles.hint, { top: idleFrame.y + idleFrame.height + 20 }, hintStyle]}
            pointerEvents="none"
          >
            {hint}
          </Animated.Text>
        ) : (
          <View style={styles.permission}>
            <Text style={styles.permissionText}>
              {hasPermission
                ? 'No camera found. Type a code with the button at the top.'
                : 'Allow the camera to scan labels and barcodes, or type a code with the button at the top.'}
            </Text>
            {hasPermission ? null : <ActionButton label="Allow camera" onPress={requestPermission} />}
          </View>
        )}

        <View style={styles.top}>
          <RoundButton icon={{ ios: 'xmark', android: 'close' }} label="Close scanner" onPress={() => router.back()} />
          <View style={styles.topRight}>
            {canScan && device.hasTorch ? (
              <RoundButton
                icon={
                  torch
                    ? { ios: 'flashlight.on.fill', android: 'flashlight_on' }
                    : { ios: 'flashlight.off.fill', android: 'flashlight_off' }
                }
                label="Torch"
                selected={torch}
                onPress={() => {
                  Haptics.selectionAsync()
                  setTorch((t) => !t)
                }}
              />
            ) : null}
            <RoundButton icon={{ ios: 'keyboard', android: 'keyboard' }} label="Type a code" onPress={typeCode} />
          </View>
        </View>

        {notice ? (
          <Animated.View
            key={notice.text}
            entering={FadeIn.duration(150)}
            exiting={FadeOut.duration(150)}
            style={styles.notice}
            pointerEvents="none"
          >
            <NoticeIcon tone={notice.tone} />
            <Text style={styles.noticeText} accessibilityLiveRegion="polite">
              {notice.text}
            </Text>
          </Animated.View>
        ) : null}

        <View style={styles.bottom} pointerEvents="box-none">
          {mode === 'move' && target ? (
            <MoveTarget
              target={target}
              movedCount={movedCount}
              onChange={() => {
                setTarget(null)
                setMovedCount(0)
              }}
            />
          ) : null}
          {canScan ? <LensPicker controls={controls} /> : null}
          <Shutter
            icon={mode === 'find' ? icons.search : { ios: 'arrow.right.square', android: 'drive_file_move' }}
            label={mode === 'find' ? 'Scan code' : 'Scan to move'}
            busy={capturing || busy}
            disabled={!canScan || !!frozen}
            onPress={() => void capture()}
          />
          <ModeTabs mode={mode} onChange={switchMode} />
        </View>
      </View>
    </GestureDetector>
  )
}

/** Lens-style shutter: captures the code in view. */
function Shutter({
  icon,
  label,
  busy,
  disabled,
  onPress,
}: {
  icon: IconName
  label: string
  busy: boolean
  disabled: boolean
  onPress: () => void
}) {
  return (
    <PressableFeedback
      onPress={onPress}
      disabled={disabled || busy}
      feedback="scale"
      borderless
      style={[styles.shutter, disabled && styles.shutterDisabled]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
    >
      <View style={styles.shutterInner}>
        {busy ? <ActivityIndicator color={SHUTTER_ICON} /> : <Icon name={icon} size={30} color={SHUTTER_ICON} />}
      </View>
    </PressableFeedback>
  )
}

function RoundButton({
  icon,
  label,
  selected,
  onPress,
}: {
  icon: IconName
  label: string
  /** For toggles (the torch). */
  selected?: boolean
  onPress: () => void
}) {
  return (
    <PressableFeedback
      onPress={onPress}
      borderless
      style={styles.round}
      hitSlop={8}
      accessibilityRole={selected === undefined ? 'button' : 'switch'}
      accessibilityState={selected === undefined ? undefined : { checked: selected }}
      accessibilityLabel={label}
    >
      <Icon name={icon} size={20} color={selected ? CAMERA_ACCENT : '#ffffff'} />
    </PressableFeedback>
  )
}

function NoticeIcon({ tone }: { tone: Notice['tone'] }) {
  const { theme } = useUnistyles()
  if (tone === 'info') return null
  return (
    <Icon
      name={
        tone === 'success'
          ? { ios: 'checkmark.circle.fill', android: 'check_circle' }
          : { ios: 'exclamationmark.circle.fill', android: 'error' }
      }
      size={18}
      color={tone === 'success' ? theme.colors.success : theme.colors.danger}
    />
  )
}

/** Where Move puts things, over the camera, with a way to pick another place. */
function MoveTarget({
  target,
  movedCount,
  onChange,
}: {
  target: EntitySummary
  movedCount: number
  onChange: () => void
}) {
  return (
    <View style={styles.target}>
      <DarkMaterial />
      <EntityThumb entity={target} size={32} />
      <View style={styles.flex}>
        <Text style={styles.targetLabel} numberOfLines={1}>
          Into {target.name}
        </Text>
        <Text style={styles.targetMeta} numberOfLines={1}>
          {movedCount ? `${pluralize(movedCount, 'thing')} moved` : 'Scan things to move'}
        </Text>
      </View>
      <PressableFeedback
        onPress={onChange}
        style={styles.change}
        accessibilityRole="button"
        accessibilityLabel="Change destination"
      >
        <Text style={styles.changeText}>Change</Text>
      </PressableFeedback>
    </View>
  )
}

/** Always dark over the camera, like the Camera app: a light material turns a washed-out grey. */
function DarkMaterial() {
  return Platform.OS === 'ios' ? (
    <BlurView style={StyleSheet.absoluteFill} intensity={80} tint="systemChromeMaterialDark" />
  ) : (
    <View style={[StyleSheet.absoluteFill, styles.panelSolid]} />
  )
}

/**
 * Floating Find / Move switcher under the shutter, with a highlight that
 * slides to the selected mode. Tap a mode, or swipe sideways anywhere.
 */
function ModeTabs({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  const reducedMotion = useReducedMotion()
  const index = MODES.findIndex((m) => m.value === mode)
  const x = useSharedValue(index * TAB_WIDTH)

  useEffect(() => {
    x.value = reducedMotion
      ? index * TAB_WIDTH
      : withTiming(index * TAB_WIDTH, { duration: 180, easing: Easing.out(Easing.cubic) })
  }, [index, x, reducedMotion])

  const indicatorStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))

  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      <DarkMaterial />
      <Animated.View style={[styles.tabIndicator, indicatorStyle]} />
      {MODES.map((m) => {
        const selected = m.value === mode
        return (
          <PressableFeedback
            key={m.value}
            onPress={() => onChange(m.value)}
            style={styles.tab}
            hitSlop={{ top: 4, bottom: 4 }}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={`${m.label} mode`}
          >
            <Text style={styles.tabLabel(selected)}>{m.label}</Text>
          </PressableFeedback>
        )
      })}
    </View>
  )
}

/** Text over the camera, in either app theme. */
const ON_DARK = {
  text: '#ffffff',
  muted: 'rgba(235, 235, 245, 0.6)',
  accent: '#a5b4fc',
}
const SHUTTER_ICON = '#1b1b1f'
const SHUTTER_SIZE = 80

const styles = StyleSheet.create((theme, rt) => ({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
  flex: {
    flex: 1,
  },
  hint: {
    position: 'absolute',
    left: theme.spacing(8),
    right: theme.spacing(8),
    ...theme.type.body,
    fontWeight: '500',
    color: '#ffffff',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.6)',
    textShadowRadius: 6,
  },
  permission: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing(5),
    paddingBottom: BOTTOM_UI,
    paddingHorizontal: theme.spacing(8),
  },
  permissionText: {
    ...theme.type.body,
    color: 'rgba(255, 255, 255, 0.85)',
    textAlign: 'center',
  },
  top: {
    position: 'absolute',
    top: rt.insets.top + theme.spacing(2),
    left: theme.spacing(3),
    right: theme.spacing(3),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topRight: {
    flexDirection: 'row',
    gap: theme.spacing(3),
  },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    overflow: 'hidden',
  },
  notice: {
    position: 'absolute',
    top: rt.insets.top + theme.spacing(2) + 44 + theme.spacing(3),
    alignSelf: 'center',
    maxWidth: '86%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing(2),
    paddingVertical: theme.spacing(2.5),
    paddingHorizontal: theme.spacing(4),
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(24, 24, 27, 0.9)',
  },
  noticeText: {
    ...theme.type.body,
    flexShrink: 1,
    color: ON_DARK.text,
  },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: rt.insets.bottom + theme.spacing(4),
    alignItems: 'center',
    gap: theme.spacing(4),
  },
  shutter: {
    width: SHUTTER_SIZE,
    height: SHUTTER_SIZE,
    borderRadius: SHUTTER_SIZE / 2,
    borderWidth: 4,
    borderColor: 'rgba(255, 255, 255, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterDisabled: {
    opacity: 0.4,
  },
  shutterInner: {
    width: SHUTTER_SIZE - 16,
    height: SHUTTER_SIZE - 16,
    borderRadius: (SHUTTER_SIZE - 16) / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
  },
  panelSolid: {
    backgroundColor: 'rgba(24, 24, 27, 0.94)',
  },
  tabs: {
    flexDirection: 'row',
    padding: TAB_PADDING,
    borderRadius: theme.radius.pill,
    overflow: 'hidden',
  },
  tab: {
    width: TAB_WIDTH,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
  },
  tabIndicator: {
    position: 'absolute',
    top: TAB_PADDING,
    left: TAB_PADDING,
    width: TAB_WIDTH,
    height: 40,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  tabLabel: (selected: boolean) => ({
    ...theme.type.body,
    fontWeight: selected ? '600' : '500',
    color: selected ? ON_DARK.text : ON_DARK.muted,
  }),
  target: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing(3),
    width: '90%',
    paddingVertical: theme.spacing(2),
    paddingLeft: theme.spacing(3),
    paddingRight: theme.spacing(1),
    borderRadius: theme.radius.lg,
    overflow: 'hidden',
  },
  targetLabel: {
    ...theme.type.body,
    fontWeight: '600',
    color: ON_DARK.text,
  },
  targetMeta: {
    ...theme.type.meta,
    color: ON_DARK.muted,
  },
  change: {
    minHeight: 44,
    paddingHorizontal: theme.spacing(3),
    borderRadius: theme.radius.md,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  changeText: {
    ...theme.type.body,
    fontWeight: '600',
    color: ON_DARK.accent,
  },
}))
