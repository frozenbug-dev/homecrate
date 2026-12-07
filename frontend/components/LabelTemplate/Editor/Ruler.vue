<script lang="ts">
  export type RulerUnit = "metric" | "imperial";

  // Thickness of the rulers in pixels
  export const RULER_SIZE = 20;
</script>

<script setup lang="ts">
  import { MM_PER_INCH } from "~~/composables/use-measurement";

  const props = withDefaults(
    defineProps<{
      width: number; // in mm
      height: number; // in mm
      pixelWidth: number; // canvas width in pixels
      pixelHeight: number; // canvas height in pixels
      unit?: RulerUnit;
      visible?: boolean;
    }>(),
    {
      unit: "metric",
      visible: true,
    }
  );

  // Collapse to zero when hidden so the slot keeps its DOM (the canvas lives in it)
  const rulerSize = computed(() => (props.visible ? RULER_SIZE : 0));

  // Unit display label
  const unitLabel = computed(() => (props.unit === "imperial" ? "in" : "mm"));

  interface Tick {
    position: number;
    label: string;
    isMajor: boolean;
  }

  /**
   * Tick marks along one edge: imperial every 1/4" with longer ticks and labels
   * on whole inches (longer ticks on halves too), metric every 5 mm with labels
   * every 10 mm.
   */
  function ticksFor(lengthMm: number, lengthPx: number): Tick[] {
    const ticks: Tick[] = [];
    const mmPerPixel = lengthMm / lengthPx;

    if (props.unit === "imperial") {
      for (let inch = 0; inch <= lengthMm / MM_PER_INCH; inch += 0.25) {
        const isWhole = inch === Math.floor(inch);
        const isHalf = inch % 0.5 === 0 && !isWhole;
        ticks.push({
          position: (inch * MM_PER_INCH) / mmPerPixel,
          label: isWhole ? String(Math.round(inch)) : "",
          isMajor: isWhole || isHalf,
        });
      }
    } else {
      for (let mm = 0; mm <= lengthMm; mm += 5) {
        const isMajor = mm % 10 === 0;
        ticks.push({ position: mm / mmPerPixel, label: isMajor ? String(mm) : "", isMajor });
      }
    }
    return ticks;
  }

  const horizontalTicks = computed(() => ticksFor(props.width, props.pixelWidth));
  const verticalTicks = computed(() => ticksFor(props.height, props.pixelHeight));
</script>

<template>
  <div class="relative inline-block align-top">
    <!-- Corner square -->
    <div
      v-if="visible"
      class="absolute top-0 left-0 z-10 flex items-center justify-center bg-muted text-[8px] text-muted-foreground"
      :style="{ width: `${rulerSize}px`, height: `${rulerSize}px` }"
    >
      {{ unitLabel }}
    </div>

    <!-- Horizontal ruler -->
    <div
      v-if="visible"
      class="absolute top-0 overflow-hidden bg-muted"
      :style="{ left: `${rulerSize}px`, width: `${pixelWidth}px`, height: `${rulerSize}px` }"
    >
      <svg :width="pixelWidth" :height="rulerSize" class="block">
        <g v-for="tick in horizontalTicks" :key="'h-' + tick.position">
          <line
            :x1="tick.position"
            :y1="tick.isMajor ? 8 : 12"
            :x2="tick.position"
            :y2="rulerSize"
            stroke="currentColor"
            class="text-muted-foreground"
            stroke-width="0.5"
          />
          <text v-if="tick.label" :x="tick.position + 2" y="8" class="fill-muted-foreground text-[8px]" font-size="8">
            {{ tick.label }}
          </text>
        </g>
      </svg>
    </div>

    <!-- Vertical ruler -->
    <div
      v-if="visible"
      class="absolute left-0 overflow-hidden bg-muted"
      :style="{ top: `${rulerSize}px`, width: `${rulerSize}px`, height: `${pixelHeight}px` }"
    >
      <svg :width="rulerSize" :height="pixelHeight" class="block">
        <g v-for="tick in verticalTicks" :key="'v-' + tick.position">
          <line
            :x1="tick.isMajor ? 8 : 12"
            :y1="tick.position"
            :x2="rulerSize"
            :y2="tick.position"
            stroke="currentColor"
            class="text-muted-foreground"
            stroke-width="0.5"
          />
          <text v-if="tick.label" :x="2" :y="tick.position + 8" class="fill-muted-foreground text-[8px]" font-size="8">
            {{ tick.label }}
          </text>
        </g>
      </svg>
    </div>

    <!-- Canvas slot -->
    <div
      class="leading-none"
      :style="{
        marginLeft: `${rulerSize}px`,
        marginTop: `${rulerSize}px`,
      }"
    >
      <slot />
    </div>
  </div>
</template>
