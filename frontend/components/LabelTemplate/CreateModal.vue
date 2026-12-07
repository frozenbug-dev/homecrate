<template>
  <BaseModal :dialog-id="DialogID.CreateLabelTemplate" :title="$t('components.label_template.create_modal.title')">
    <form class="flex flex-col gap-4" @submit.prevent="handleSubmit">
      <div class="space-y-2">
        <Label for="name">{{ $t("components.label_template.form.name") }}</Label>
        <Input id="name" v-model="form.name" :placeholder="$t('components.label_template.form.name_placeholder')" />
      </div>

      <div class="space-y-2">
        <Label for="description">{{ $t("components.label_template.form.description") }}</Label>
        <Textarea
          id="description"
          v-model="form.description"
          :placeholder="$t('components.label_template.form.description_placeholder')"
          rows="2"
        />
      </div>

      <div class="space-y-2">
        <Label for="preset">{{ $t("components.label_template.form.label_preset") }}</Label>
        <LabelTemplatePresetSelect id="preset" v-model="form.preset" :presets="presets ?? []" @pick="applyPreset" />
      </div>

      <div class="grid grid-cols-2 gap-4">
        <div class="space-y-2">
          <Label for="width">{{ $t("components.label_template.form.width") }}</Label>
          <LabelTemplateMeasurementInput id="width" v-model="form.width" :min="1" :disabled="isWidthLocked" />
        </div>
        <div class="space-y-2">
          <Label for="height">{{ $t("components.label_template.form.height") }}</Label>
          <LabelTemplateMeasurementInput id="height" v-model="form.height" :min="1" :disabled="isHeightLocked" />
        </div>
      </div>

      <div class="space-y-2">
        <Label for="dpi">{{ $t("components.label_template.form.dpi") }}</Label>
        <Select :model-value="String(form.dpi)" @update:model-value="v => (form.dpi = Number(v))">
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="150">{{ $t("components.label_template.form.dpi_option", { dpi: 150 }) }}</SelectItem>
            <SelectItem value="203">{{ $t("components.label_template.form.dpi_option", { dpi: 203 }) }}</SelectItem>
            <SelectItem value="300">{{
              $t("components.label_template.form.dpi_recommended", { dpi: 300 })
            }}</SelectItem>
            <SelectItem value="600">{{ $t("components.label_template.form.dpi_option", { dpi: 600 }) }}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div class="flex items-center justify-between">
        <div class="space-y-0.5">
          <Label for="shared">{{ $t("components.label_template.form.share_with_group") }}</Label>
          <p class="text-xs text-muted-foreground">
            {{ $t("components.label_template.form.share_description") }}
          </p>
        </div>
        <Switch id="shared" v-model="form.isShared" />
      </div>

      <div class="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" @click="closeDialog(DialogID.CreateLabelTemplate)">
          {{ $t("global.cancel") }}
        </Button>
        <Button type="submit" :disabled="isSubmitting">
          {{ $t("global.create") }}
        </Button>
      </div>
    </form>
  </BaseModal>
</template>

<script setup lang="ts">
  import { useI18n } from "vue-i18n";
  import { toast } from "@/components/ui/sonner";
  import { Button } from "@/components/ui/button";
  import { Input } from "@/components/ui/input";
  import { Label } from "@/components/ui/label";
  import { Textarea } from "@/components/ui/textarea";
  import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
  import { Switch } from "@/components/ui/switch";
  import { useDialog, DialogID } from "@/components/ui/dialog-provider/utils";
  import BaseModal from "@/components/App/CreateModal.vue";
  import type { LabelTemplateCreate, LabelmakerLabelPreset } from "~/lib/api/types/data-contracts";
  import LabelTemplateMeasurementInput from "~/components/LabelTemplate/MeasurementInput.vue";
  import LabelTemplatePresetSelect from "~/components/LabelTemplate/PresetSelect.vue";

  const emit = defineEmits<{
    created: [id: string];
  }>();

  const { t } = useI18n();
  const { closeDialog, registerOpenDialogCallback } = useDialog();
  const { create } = useLabelTemplateActions();

  const form = reactive<LabelTemplateCreate>({
    name: "",
    description: "",
    width: 62,
    height: 29,
    preset: "",
    isShared: false,
    outputFormat: "png",
    dpi: 300,
    canvasData: {},
    offsetX: 0,
    offsetY: 0,
  });

  const isSubmitting = ref(false);
  const { presets } = useLabelPresets();

  const selectedPreset = computed(() => (form.preset && presets.value?.find(p => p.key === form.preset)) || null);

  // Determine if width should be locked (preset selected)
  const isWidthLocked = computed(() => {
    return !!selectedPreset.value;
  });

  // Determine if height should be locked (non-continuous preset selected)
  const isHeightLocked = computed(() => {
    return selectedPreset.value ? !selectedPreset.value.continuous : false;
  });

  function applyPreset(preset: LabelmakerLabelPreset | null) {
    // A custom size keeps whatever dimensions the user entered
    if (!preset) return;
    form.width = preset.width;
    if (!preset.continuous) {
      // Die-cut/sheet labels: set fixed height
      form.height = preset.height;
    } else if (form.height < 10) {
      // Continuous: keep the current height unless it is unusably small
      form.height = preset.height || 29;
    }
  }

  async function handleSubmit() {
    if (!form.name.trim()) {
      toast.error(t("components.label_template.validation.name_required"));
      return;
    }

    isSubmitting.value = true;

    try {
      const template = await create(form);
      if (template) {
        toast.success(t("components.label_template.toast.created"));
        emit("created", template.id);
        closeDialog(DialogID.CreateLabelTemplate);
        resetForm();

        // Navigate to editor
        navigateTo(`/label-templates/${template.id}/edit`);
      }
    } catch {
      toast.error(t("components.label_template.toast.create_failed"));
    } finally {
      isSubmitting.value = false;
    }
  }

  function resetForm() {
    form.name = "";
    form.description = "";
    form.width = 62;
    form.height = 29;
    form.preset = "";
    form.isShared = false;
    form.outputFormat = "png";
    form.dpi = 300;
    form.canvasData = {};
  }

  registerOpenDialogCallback(DialogID.CreateLabelTemplate, () => {
    resetForm();
  });
</script>
