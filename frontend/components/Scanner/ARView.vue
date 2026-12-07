<template>
  <div ref="container" class="relative h-dvh w-dvw overflow-hidden bg-black">
    <!-- Camera feed -->
    <video ref="videoEl" class="size-full object-cover" autoplay muted playsinline poster="data:image/gif,AAAA" />

    <!-- Error state -->
    <div v-if="error" class="absolute inset-0 flex items-center justify-center bg-background/90 p-6">
      <div class="flex max-w-sm flex-col items-center gap-4 text-center">
        <CircleAlert class="size-12 text-destructive" />
        <p class="text-sm text-foreground">{{ t(error) }}</p>
        <Button variant="outline" @click="startCamera">
          {{ t("scanner_ar.retry") }}
        </Button>
      </div>
    </div>

    <!-- Overlay cards -->
    <ScannerAROverlayCard
      v-for="detection in detections"
      :key="`${detection.entityType}:${detection.id}`"
      :position="detection.boundingBox"
      :pose="detection.pose"
      :corner-points="detection.cornerPoints"
      :entity="detection.data"
      :entity-type="detection.entityType"
      :loading="detection.loading"
      :error="detection.error"
    />

    <!-- Product barcode: offer to look it up, above the bottom bar -->
    <div v-if="productBarcode" class="absolute inset-x-0 bottom-20 z-30 flex justify-center px-4">
      <div
        role="status"
        class="flex max-w-full items-center gap-3 rounded-xl border bg-background/90 p-3 shadow-lg backdrop-blur-xs"
      >
        <BarcodeIcon class="size-5 shrink-0 text-muted-foreground" />
        <div class="min-w-0">
          <p class="text-xs text-muted-foreground">
            {{ productBarcode.format }} {{ t("scanner.barcode_detected_message") }}
          </p>
          <p class="truncate font-mono text-sm font-semibold">{{ productBarcode.value }}</p>
        </div>
        <Button size="sm" class="shrink-0" @click="emit('lookupProduct', productBarcode.value)">
          {{ t("scanner.barcode_fetch_data") }}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          class="size-8 shrink-0 text-muted-foreground"
          :aria-label="t('global.close')"
          @click="productBarcode = null"
        >
          <X class="size-4" />
        </Button>
      </div>
    </div>

    <!-- Controls -->
    <ScannerARControls :is-scanning="isScanning" @back="emit('close')" @switch-camera="switchCamera" />
  </div>
</template>

<script setup lang="ts">
  import { BarcodeIcon, CircleAlert, X } from "@lucide/vue";
  import { ref, onMounted, onBeforeUnmount, watch } from "vue";
  import { useI18n } from "vue-i18n";
  import { useBarcodeDetector } from "@/composables/use-barcode-detector";
  import { Button } from "@/components/ui/button";
  import ScannerAROverlayCard from "@/components/Scanner/AROverlayCard.vue";
  import ScannerARControls from "@/components/Scanner/ARControls.vue";

  const { t } = useI18n();
  const videoEl = ref<HTMLVideoElement>();
  const container = ref<HTMLDivElement>();

  const emit = defineEmits<{
    close: [];
    /** A product barcode (EAN/UPC) to look up */
    lookupProduct: [barcode: string];
  }>();

  const { isScanning, error, detections, productBarcode, startCamera, stopCamera, switchCamera } =
    useBarcodeDetector(videoEl);

  let lastDetectionCount = 0;
  watch(detections, val => {
    if (val.length !== lastDetectionCount) {
      console.debug(
        "[AR:View] detections count changed:",
        lastDetectionCount,
        "->",
        val.length,
        val.map(d => `${d.entityType}:${d.id} loading=${d.loading} error=${d.error}`)
      );
      lastDetectionCount = val.length;
    }
  });

  watch(error, val => {
    if (val) console.error("[AR:View] error state:", val);
  });

  onMounted(() => {
    console.debug("[AR:View] mounted, videoEl:", !!videoEl.value);
    startCamera();
  });

  onBeforeUnmount(() => {
    stopCamera();
  });
</script>
