<template>
  <div class="flex w-full items-center gap-1.5">
    <Checkbox :id="id" v-model="value" class="size-6" />
    <Label :for="id" class="cursor-pointer">
      {{ label }}
    </Label>
  </div>
</template>

<script setup lang="ts">
  import { Label } from "@/components/ui/label";
  import { Checkbox } from "@/components/ui/checkbox";

  const props = defineProps({
    modelValue: {
      type: Boolean,
      default: false,
    },
    label: {
      type: String,
      default: "",
    },
  });

  const value = useVModel(props, "modelValue");

  const id = useId();
</script>
