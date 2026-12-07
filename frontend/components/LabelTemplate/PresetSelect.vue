<script setup lang="ts">
  import { useI18n } from "vue-i18n";
  import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
  import type { LabelmakerLabelPreset } from "~/lib/api/types/data-contracts";

  /**
   * Picks a label preset, grouped by brand and kind, with a hint about the
   * chosen one below. The model is the preset key, "" for a custom size.
   * `pick` hands the parent the chosen preset (null for a custom size) so it
   * can apply the preset's size to its own form.
   */
  const model = defineModel<string | null | undefined>({ required: true });

  const props = defineProps<{
    presets: LabelmakerLabelPreset[];
    id?: string;
    /** Show sizes as "(62 mm)" instead of "(continuous, 62 mm wide)", for narrow panels */
    compactSizes?: boolean;
  }>();

  const emit = defineEmits<{ pick: [preset: LabelmakerLabelPreset | null] }>();

  const { t } = useI18n();
  const measurement = useMeasurement();

  type PresetCategory = "sheet" | "continuous" | "die-cut";
  const categoryOrder: PresetCategory[] = ["sheet", "die-cut", "continuous"];
  function categoryOf(preset: LabelmakerLabelPreset): PresetCategory {
    if (preset.sheetLayout) return "sheet";
    if (preset.continuous) return "continuous";
    return "die-cut";
  }

  const groups = computed(() => {
    const custom = t("components.label_template.form.brand_custom");
    const byBrand: Record<string, Record<PresetCategory, LabelmakerLabelPreset[]>> = {};
    for (const preset of props.presets) {
      const brand = preset.brand || custom;
      byBrand[brand] ??= { sheet: [], continuous: [], "die-cut": [] };
      byBrand[brand][categoryOf(preset)].push(preset);
    }

    const brandOrder = ["Avery", "Brother", "Dymo", "Brady", "Zebra", custom];
    for (const brand of Object.keys(byBrand)) if (!brandOrder.includes(brand)) brandOrder.push(brand);

    const categoryLabels: Record<PresetCategory, string> = {
      sheet: t("components.label_template.form.sheet_labels"),
      continuous: t("components.label_template.form.continuous_labels"),
      "die-cut": t("components.label_template.form.die_cut_labels"),
    };

    return brandOrder.flatMap(brand =>
      categoryOrder
        .map(category => ({ category, list: byBrand[brand]?.[category] ?? [] }))
        .filter(({ list }) => list.length > 0)
        .map(({ category, list }) => ({
          key: `${brand}-${category}`,
          label: `${brand} · ${categoryLabels[category]}`,
          presets: [...list].sort((a, b) => a.name.localeCompare(b.name)),
        }))
    );
  });

  const selected = computed(() => props.presets.find(p => p.key === model.value) ?? null);

  function sizeLabel(preset: LabelmakerLabelPreset) {
    if (props.compactSizes) {
      return preset.continuous ? measurement.format(preset.width) : measurement.formatSize(preset.width, preset.height);
    }
    return preset.continuous
      ? t("components.label_template.form.size_continuous", { width: measurement.format(preset.width) })
      : t("components.label_template.form.size_die_cut", { size: measurement.formatSize(preset.width, preset.height) });
  }

  const hint = computed(() => {
    const preset = selected.value;
    if (preset?.sheetLayout) {
      return t("components.label_template.form.sheet_preset_hint", {
        cols: preset.sheetLayout.columns,
        rows: preset.sheetLayout.rows,
      });
    }
    if (preset?.twoColor) return t("components.label_template.form.two_color_hint");
    if (preset?.continuous) return t("components.label_template.form.continuous_hint");
    if (preset) return t("components.label_template.form.die_cut_hint");
    return t("components.label_template.form.preset_hint");
  });

  function onChange(value: unknown) {
    const key = String(value ?? "");
    // "custom" is the backend's free-size preset (0 x 0 mm); treat it as no preset.
    const preset = key === "none" || key === "custom" ? null : (props.presets.find(p => p.key === key) ?? null);
    model.value = preset ? key : "";
    emit("pick", preset);
  }
</script>

<template>
  <Select :model-value="model || 'none'" @update:model-value="onChange">
    <SelectTrigger :id="id">
      <SelectValue />
    </SelectTrigger>
    <SelectContent class="max-h-80">
      <SelectItem value="none">{{ $t("components.label_template.form.preset_custom") }}</SelectItem>
      <template v-for="group in groups" :key="group.key">
        <div class="px-2 py-1.5 text-xs font-semibold text-muted-foreground">
          {{ group.label }}
        </div>
        <SelectItem v-for="preset in group.presets" :key="preset.key" :value="preset.key">
          {{ preset.name }}
          <span v-if="preset.twoColor" class="ml-1 font-medium text-red-600 dark:text-red-400">
            {{ $t("components.label_template.form.two_color") }}
          </span>
          <span class="text-muted-foreground" :class="{ 'ml-1': compactSizes }">({{ sizeLabel(preset) }})</span>
        </SelectItem>
      </template>
    </SelectContent>
  </Select>
  <p class="text-xs text-muted-foreground">{{ hint }}</p>
</template>
