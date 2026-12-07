<script setup lang="ts">
  import { ALargeSmall, BoldIcon, TextAlignCenter, TextAlignEnd, TextAlignStart, WrapText } from "@lucide/vue";
  import { useEditorUnit, useLiveFabricObject } from "./inspector";
  import { Button } from "@/components/ui/button";
  import { Label } from "@/components/ui/label";
  import { NumberField } from "@/components/ui/number-field";
  import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

  const props = withDefaults(
    defineProps<{
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      selectedObject: any;
      /** Bumped by the parent after in-place changes to the selected Fabric object */
      revision?: number;
      /** Unit the width field is shown in; the canvas itself works in CSS pixels at 96 dpi */
      unit?: "mm" | "in";
    }>(),
    { unit: "mm", revision: 0 }
  );

  const object = useLiveFabricObject(
    () => props.selectedObject,
    () => props.revision
  );

  const { pxPerUnit: widthPxPerUnit, decimals: widthDecimals, step: widthStep } = useEditorUnit(() => props.unit);

  const emit = defineEmits<{
    updateObject: [updates: Record<string, unknown>];
  }>();

  // Reactive properties
  const objectProps = computed(() => {
    if (!object.value) return null;

    const obj = object.value;
    const data = obj.data || {};

    return {
      fontSize: obj.fontSize || 16,
      fontWeight: String(obj.fontWeight || "normal"),
      fill: obj.fill?.toString() || "#000000",
      textAlign: obj.textAlign || "left",
      // Textbox-specific
      textboxWidth: Math.round(obj.width || 150),
      autofit: data.autofit || false,
      wrap: data.wrap === true,
      fixedWidth: data.fixedWidth || Math.round(obj.width || 150),
      fixedHeight: data.fixedHeight || null,
      maxFontSize: data.maxFontSize || obj.fontSize || 16,
    };
  });

  function handleFontSizeChange(value: string) {
    const numValue = parseInt(value, 10);
    if (!isNaN(numValue) && numValue > 0) {
      emit("updateObject", { fontSize: numValue });
    }
  }

  function handleFontWeightChange(pressed: boolean) {
    emit("updateObject", { fontWeight: pressed ? "bold" : "normal" });
  }

  function handleColorChange(event: Event) {
    const target = event.target as HTMLInputElement;
    emit("updateObject", { fill: target.value });
  }

  function handleTextAlignChange(align: string) {
    emit("updateObject", { textAlign: align });
  }

  const textboxWidthInUnit = computed(() =>
    objectProps.value ? (objectProps.value.textboxWidth / widthPxPerUnit.value).toFixed(widthDecimals.value) : ""
  );

  function handleTextboxWidthChange(value: string) {
    const numValue = parseFloat(value);
    if (!isNaN(numValue) && numValue > 0) {
      const width = Math.max(1, Math.round(numValue * widthPxPerUnit.value));
      // Autofit sizes the box back to data.fixedWidth, so keep both in step.
      emit("updateObject", {
        width,
        data: { ...props.selectedObject?.data, fixedWidth: width },
      });
    }
  }

  function handleAutofitChange(event: Event) {
    const target = event.target as HTMLInputElement;
    const currentData = props.selectedObject?.data || {};
    emit("updateObject", {
      data: {
        ...currentData,
        autofit: target.checked,
        maxFontSize: currentData.maxFontSize || props.selectedObject?.fontSize || 16,
        // Autofit needs a bound to fit into; start from the box as it is.
        fixedHeight: currentData.fixedHeight || Math.round(props.selectedObject?.height || 30),
      },
    });
  }

  // Wrapping turns the box into a frame: text stays inside it and the frame
  // keeps its size. Off means one line, cut at the frame's right edge.
  function handleWrapChange(wrap: boolean) {
    const currentData = props.selectedObject?.data || {};
    emit("updateObject", {
      data: {
        ...currentData,
        wrap,
        fixedWidth: currentData.fixedWidth || Math.round(props.selectedObject?.width || 150),
      },
    });
  }

  function handleFixedHeightChange(value: string) {
    const numValue = parseInt(value, 10);
    const currentData = props.selectedObject?.data || {};
    emit("updateObject", {
      data: {
        ...currentData,
        fixedHeight: isNaN(numValue) || numValue <= 0 ? null : numValue,
      },
    });
  }

  function handleFixedWidthChange(value: string) {
    const numValue = parseInt(value, 10);
    const currentData = props.selectedObject?.data || {};
    const newWidth = isNaN(numValue) || numValue <= 0 ? 150 : numValue;
    emit("updateObject", {
      width: newWidth,
      data: {
        ...currentData,
        fixedWidth: newWidth,
      },
    });
  }
</script>

<template>
  <!-- Sits inside the editor's selection toolbar, which draws the card around it -->
  <div v-if="objectProps" class="flex min-w-0 flex-wrap items-center gap-1.5">
    <!-- Font Size -->
    <div class="flex items-center gap-1">
      <ALargeSmall class="size-4 text-muted-foreground" />
      <NumberField
        :model-value="objectProps.fontSize"
        class="h-8 w-16"
        :min="6"
        :max="72"
        @update:model-value="v => handleFontSizeChange(String(v ?? ''))"
      />
    </div>

    <!-- Bold Toggle -->
    <Button
      :variant="objectProps.fontWeight === 'bold' ? 'default' : 'outline'"
      size="icon"
      class="size-8"
      :aria-label="$t('components.label_template.editor.toolbar.bold')"
      @click="handleFontWeightChange(objectProps.fontWeight !== 'bold')"
    >
      <BoldIcon class="size-4" />
    </Button>
    <Button
      :variant="objectProps.wrap ? 'default' : 'outline'"
      size="icon"
      class="size-8"
      :aria-pressed="objectProps.wrap"
      :aria-label="$t('components.label_template.editor.toolbar.wrap')"
      :title="$t('components.label_template.editor.toolbar.wrap')"
      @click="handleWrapChange(!objectProps.wrap)"
    >
      <WrapText class="size-4" />
    </Button>

    <div class="h-5 w-px bg-border" />

    <!-- Text Alignment -->
    <div class="flex items-center">
      <Button
        :variant="objectProps.textAlign === 'left' ? 'default' : 'outline'"
        size="icon"
        class="size-8 rounded-r-none"
        :aria-label="$t('components.label_template.editor.toolbar.align_left')"
        @click="handleTextAlignChange('left')"
      >
        <TextAlignStart class="size-4" />
      </Button>
      <Button
        :variant="objectProps.textAlign === 'center' ? 'default' : 'outline'"
        size="icon"
        class="size-8 rounded-none border-x-0"
        :aria-label="$t('components.label_template.editor.toolbar.align_center')"
        @click="handleTextAlignChange('center')"
      >
        <TextAlignCenter class="size-4" />
      </Button>
      <Button
        :variant="objectProps.textAlign === 'right' ? 'default' : 'outline'"
        size="icon"
        class="size-8 rounded-l-none"
        :aria-label="$t('components.label_template.editor.toolbar.align_right')"
        @click="handleTextAlignChange('right')"
      >
        <TextAlignEnd class="size-4" />
      </Button>
    </div>

    <div class="h-5 w-px bg-border" />

    <!-- Text Color -->
    <div class="flex items-center gap-1">
      <input
        type="color"
        :value="objectProps.fill"
        class="size-8 cursor-pointer rounded border"
        @input="handleColorChange"
      />
    </div>

    <div class="h-5 w-px bg-border" />

    <!-- Text Width -->
    <div class="flex items-center gap-1">
      <Label class="text-xs text-muted-foreground">W</Label>
      <NumberField
        :model-value="Number(textboxWidthInUnit)"
        :step="widthStep"
        class="h-8 w-20"
        :min="0"
        @update:model-value="v => handleTextboxWidthChange(String(v ?? ''))"
      />
      <span class="shrink-0 text-xs text-muted-foreground">{{ unit }}</span>
    </div>

    <!-- Autofit Popover -->
    <Popover>
      <PopoverTrigger as-child>
        <Button variant="outline" size="sm" :class="{ 'border-primary': objectProps.autofit }">
          {{ $t("components.label_template.editor.properties.autofit") }}
          <span v-if="objectProps.autofit" class="ml-1 size-2 rounded-full bg-primary" />
        </Button>
      </PopoverTrigger>
      <PopoverContent class="w-64" align="start">
        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <Label for="autofit" class="text-sm">
              {{ $t("components.label_template.editor.properties.autofit") }}
            </Label>
            <input
              id="autofit"
              type="checkbox"
              :checked="objectProps.autofit"
              class="size-4"
              @change="handleAutofitChange"
            />
          </div>

          <template v-if="objectProps.autofit">
            <div class="grid grid-cols-2 gap-2">
              <div class="space-y-1">
                <Label for="fixedWidth" class="text-xs text-muted-foreground">
                  {{ $t("components.label_template.editor.properties.max_width") }}
                </Label>
                <div class="flex items-center gap-1">
                  <NumberField
                    id="fixedWidth"
                    :model-value="objectProps.fixedWidth || null"
                    :placeholder="$t('components.label_template.editor.properties.auto')"
                    class="h-7 text-xs"
                    :min="20"
                    @update:model-value="v => handleFixedWidthChange(String(v ?? ''))"
                  />
                  <span class="text-xs text-muted-foreground">px</span>
                </div>
              </div>
              <div class="space-y-1">
                <Label for="fixedHeight" class="text-xs text-muted-foreground">
                  {{ $t("components.label_template.editor.properties.max_height") }}
                </Label>
                <div class="flex items-center gap-1">
                  <NumberField
                    id="fixedHeight"
                    :model-value="objectProps.fixedHeight || null"
                    :placeholder="$t('components.label_template.editor.properties.auto')"
                    class="h-7 text-xs"
                    :min="10"
                    @update:model-value="v => handleFixedHeightChange(String(v ?? ''))"
                  />
                  <span class="text-xs text-muted-foreground">px</span>
                </div>
              </div>
            </div>
            <p class="text-xs text-muted-foreground">
              {{ $t("components.label_template.editor.properties.autofit_hint") }}
            </p>
          </template>
        </div>
      </PopoverContent>
    </Popover>
  </div>
</template>
