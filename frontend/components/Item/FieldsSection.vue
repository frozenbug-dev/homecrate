<script setup lang="ts">
  import { useI18n } from "vue-i18n";
  import { Plus } from "@lucide/vue";
  import type { EntityFieldData } from "~/lib/api/types/data-contracts";
  import FieldsEditor from "~/components/Item/FieldsEditor.vue";
  import { PANEL_HEADING_TEXT } from "./properties-panel";

  /**
   * The Fields group of a properties panel: a heading with an add button, the
   * fields editor, and an "Add field" link while there are none.
   */
  defineProps<{ fields: EntityFieldData[] }>();
  const emit = defineEmits<{ save: [fields: EntityFieldData[]] }>();

  const { t } = useI18n();
  const editor = useTemplateRef<InstanceType<typeof FieldsEditor>>("editor");
</script>

<template>
  <section>
    <div class="mb-1 flex items-center justify-between">
      <h3 :class="PANEL_HEADING_TEXT">{{ t("shell.item_page.fields") }}</h3>
      <button
        type="button"
        class="-mr-1 flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        :aria-label="t('shell.item_page.add_field')"
        :title="t('shell.item_page.add_field')"
        @click="editor?.add()"
      >
        <Plus class="size-3.5" />
      </button>
    </div>
    <FieldsEditor ref="editor" compact :fields="fields" @save="next => emit('save', next)" />
    <button
      v-if="fields.length === 0 && !editor?.adding"
      type="button"
      class="-ml-1.5 rounded-md px-1.5 py-1 text-muted-foreground hover:bg-muted hover:text-foreground"
      @click="editor?.add()"
    >
      {{ t("shell.item_page.add_field") }}
    </button>
  </section>
</template>
