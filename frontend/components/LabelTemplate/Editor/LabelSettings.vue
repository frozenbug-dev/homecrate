<script setup lang="ts">
  import { Input } from "@/components/ui/input";
  import { Label } from "@/components/ui/label";
  import { NumberField } from "@/components/ui/number-field";
  import { Textarea } from "@/components/ui/textarea";
  import { Switch } from "@/components/ui/switch";
  import { Button } from "@/components/ui/button";
  import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
  import type { LabelmakerLabelPreset } from "~/lib/api/types/data-contracts";
  import type { LabelBorder } from "./label-border";
  import LabelTemplateMeasurementInput from "~/components/LabelTemplate/MeasurementInput.vue";
  import LabelTemplatePresetSelect from "~/components/LabelTemplate/PresetSelect.vue";

  export interface EditorSettings {
    name: string;
    description: string;
    width: number;
    height: number;
    preset: string;
    dpi: number;
    isShared: boolean;
  }

  export interface DisplaySettings {
    showRuler: boolean;
    showGrid: boolean;
    snapToGrid: boolean;
    gridSize: number;
  }

  const settings = defineModel<EditorSettings>({ required: true });
  const display = defineModel<DisplaySettings>("display", { required: true });
  const border = defineModel<LabelBorder>("border", { required: true });

  const props = defineProps<{
    presets: LabelmakerLabelPreset[];
  }>();

  const selectedPreset = computed(() => props.presets.find(p => p.key === settings.value.preset) ?? null);
  const isWidthLocked = computed(() => !!selectedPreset.value);
  const isHeightLocked = computed(() => (selectedPreset.value ? !selectedPreset.value.continuous : false));

  function applyPreset(preset: LabelmakerLabelPreset | null) {
    if (!preset) return;
    settings.value.width = preset.width;
    if (!preset.continuous) settings.value.height = preset.height;
  }

  const orientation = computed(() => (settings.value.width >= settings.value.height ? "horizontal" : "vertical"));
  function toggleOrientation() {
    const w = settings.value.width;
    settings.value.width = settings.value.height;
    settings.value.height = w;
  }

  const dpiOptions = [150, 203, 300, 600];
</script>

<template>
  <div class="space-y-5">
    <div class="space-y-2">
      <Label for="ls-name">{{ $t("components.label_template.form.name") }}</Label>
      <Input id="ls-name" v-model="settings.name" />
    </div>
    <div class="space-y-2">
      <Label for="ls-description">{{ $t("components.label_template.form.description") }}</Label>
      <Textarea id="ls-description" v-model="settings.description" rows="2" />
    </div>

    <div class="space-y-2">
      <Label>{{ $t("components.label_template.form.label_preset") }}</Label>
      <LabelTemplatePresetSelect v-model="settings.preset" :presets="presets" compact-sizes @pick="applyPreset" />
    </div>

    <div class="grid grid-cols-2 gap-3">
      <div class="space-y-2">
        <Label for="ls-width">{{ $t("components.label_template.form.width") }}</Label>
        <LabelTemplateMeasurementInput id="ls-width" v-model="settings.width" :min="1" :disabled="isWidthLocked" />
      </div>
      <div class="space-y-2">
        <Label for="ls-height">{{ $t("components.label_template.form.height") }}</Label>
        <LabelTemplateMeasurementInput id="ls-height" v-model="settings.height" :min="1" :disabled="isHeightLocked" />
      </div>
    </div>

    <div v-if="!isWidthLocked && !isHeightLocked" class="flex items-center justify-between">
      <Label class="text-sm">{{ $t("components.label_template.editor.display.orientation") }}</Label>
      <Button variant="outline" size="sm" @click="toggleOrientation">
        {{
          orientation === "horizontal"
            ? $t("components.label_template.editor.display.horizontal")
            : $t("components.label_template.editor.display.vertical")
        }}
      </Button>
    </div>

    <div class="grid grid-cols-2 gap-3">
      <div class="space-y-2">
        <Label>{{ $t("components.label_template.form.dpi") }}</Label>
        <Select :model-value="String(settings.dpi)" @update:model-value="v => (settings.dpi = Number(v))">
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem v-for="d in dpiOptions" :key="d" :value="String(d)">{{ d }} dpi</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>

    <div class="flex items-center justify-between gap-4 rounded-md border p-3">
      <div class="space-y-0.5">
        <Label for="ls-shared">{{ $t("components.label_template.form.share_with_group") }}</Label>
        <p class="text-xs text-muted-foreground">
          {{ $t("components.label_template.form.share_description") }}
        </p>
      </div>
      <Switch id="ls-shared" v-model="settings.isShared" />
    </div>

    <div class="space-y-3 rounded-md border p-3">
      <div class="flex items-center justify-between gap-4">
        <div class="space-y-0.5">
          <Label for="ls-border">{{ $t("components.label_template.form.border") }}</Label>
          <p class="text-xs text-muted-foreground">
            {{ $t("components.label_template.form.border_description") }}
          </p>
        </div>
        <Switch id="ls-border" v-model="border.enabled" />
      </div>
      <div v-if="border.enabled" class="grid grid-cols-2 gap-3">
        <div class="space-y-1">
          <Label for="ls-border-width" class="text-xs text-muted-foreground">
            {{ $t("components.label_template.form.border_width") }}
          </Label>
          <LabelTemplateMeasurementInput
            id="ls-border-width"
            v-model="border.width"
            :min="0.1"
            :max="10"
            input-class="h-8"
          />
        </div>
        <div class="space-y-1">
          <Label for="ls-border-inset" class="text-xs text-muted-foreground">
            {{ $t("components.label_template.form.border_inset") }}
          </Label>
          <LabelTemplateMeasurementInput id="ls-border-inset" v-model="border.inset" :min="0" input-class="h-8" />
        </div>
        <div class="space-y-1">
          <Label for="ls-border-color" class="text-xs text-muted-foreground">
            {{ $t("components.label_template.form.border_color") }}
          </Label>
          <input
            id="ls-border-color"
            v-model="border.color"
            type="color"
            class="h-8 w-full cursor-pointer rounded border bg-background"
          />
        </div>
      </div>
    </div>

    <div class="space-y-3 border-t pt-4">
      <h4 class="text-sm font-medium">
        {{ $t("components.label_template.editor.display.title") }}
      </h4>
      <label class="flex items-center justify-between text-sm">
        {{ $t("components.label_template.editor.display.show_ruler") }}
        <input v-model="display.showRuler" type="checkbox" class="size-4" />
      </label>
      <label class="flex items-center justify-between text-sm">
        {{ $t("components.label_template.editor.display.show_grid") }}
        <input v-model="display.showGrid" type="checkbox" class="size-4" />
      </label>
      <label class="flex items-center justify-between text-sm">
        {{ $t("components.label_template.editor.display.snap_to_grid") }}
        <input v-model="display.snapToGrid" type="checkbox" class="size-4" />
      </label>
      <div class="flex items-center justify-between gap-3 text-sm">
        <Label for="ls-grid" class="text-sm">{{ $t("components.label_template.editor.display.grid_size") }}</Label>
        <div class="flex items-center gap-1">
          <NumberField
            id="ls-grid"
            :model-value="display.gridSize"
            :min="5"
            :max="50"
            :step="5"
            class="h-8 w-20"
            @update:model-value="v => (display.gridSize = v ?? 5)"
          />
          <span class="text-xs text-muted-foreground">px</span>
        </div>
      </div>
    </div>
  </div>
</template>
