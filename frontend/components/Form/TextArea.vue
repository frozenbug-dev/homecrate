<template>
  <div class="flex w-full flex-col gap-1.5">
    <Label :for="id" class="flex w-full px-1">
      <span>{{ label }}</span>
      <span class="grow" />
      <span :class="{ 'text-destructive': isLengthInvalid }">
        {{ lengthIndicator }}
      </span>
    </Label>
    <Textarea
      :id="id"
      v-model="value"
      :placeholder="placeholder"
      class="min-h-28 w-full resize-none"
      @keydown="handleKeyDown"
    />
  </div>
</template>

<script lang="ts" setup>
  import { computed } from "vue";
  import { utf8Length } from "@/lib/utils";
  import { Label } from "~/components/ui/label";
  import { Textarea } from "~/components/ui/textarea";

  const props = defineProps({
    label: {
      type: String,
      required: true,
    },
    modelValue: {
      type: String,
      required: true,
    },
    placeholder: {
      type: String,
      default: "",
    },
    maxLength: {
      type: Number,
      default: -1,
      required: false,
    },
    minLength: {
      type: Number,
      default: -1,
      required: false,
    },
  });

  const id = useId();
  const value = useVModel(props, "modelValue");

  const isLengthInvalid = computed(() => {
    if (typeof value.value !== "string") return false;
    const len = utf8Length(value.value);
    const max = props.maxLength;
    const min = props.minLength;
    // invalid if max length exists and is exceeded OR min length exists and is not met
    return (max !== -1 && len > max) || (min !== -1 && len < min);
  });

  const lengthIndicator = computed(() => {
    if (typeof value.value !== "string") return "";
    const max = props.maxLength;
    if (max !== -1) {
      return `${utf8Length(value.value)}/${max}`;
    }
    return "";
  });

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey && event.key === "Enter") {
      // find the closest ancestor form element
      const targetElement = event.target as HTMLElement;
      const form = targetElement.closest("form");

      if (form) {
        event.preventDefault();
        form.requestSubmit();
      }
    }
  };
</script>
