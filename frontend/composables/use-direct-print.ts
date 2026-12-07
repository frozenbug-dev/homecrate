import { useI18n } from "vue-i18n";
import type { LabelPrintItem, LabelTemplatePrintResponse } from "~~/lib/api/types/data-contracts";
import type { LabelTarget } from "./use-label-templates";

/** An entity to print with its number of copies (items and places take the same shape). */
type LabelPrintEntry = LabelPrintItem;

/**
 * Whether the server has an admin-configured label print command
 * (HBOX_LABEL_MAKER_PRINT_COMMAND). Reads the same status the basic label uses.
 */
export function useServerLabelPrinting() {
  const pubApi = usePublicApi();

  const { data: status, pending } = useAsyncData("server-label-printing-status", async () => {
    const { data, error } = await pubApi.status();
    if (error) return null;
    return data;
  });

  const labelPrinting = computed(() => status.value?.labelPrinting === true);

  return { labelPrinting, pending };
}

export function useDirectPrint() {
  const api = useUserApi();
  const { t } = useI18n();

  /**
   * Sends labels to the server's label printer.
   * @param entries - Entity IDs, or entities with a quantity each
   * @param copies - Copies per label for entries without a quantity
   */
  async function printLabels(
    templateId: string,
    target: LabelTarget,
    entries: string[] | LabelPrintEntry[],
    copies: number = 1
  ): Promise<LabelTemplatePrintResponse | null> {
    const withQuantities = entries.length > 0 && typeof entries[0] === "object";
    const ids = withQuantities ? [] : (entries as string[]);
    const counted = withQuantities ? (entries as LabelPrintEntry[]) : [];

    const { data, error } =
      target === "location"
        ? await api.labelTemplates.printLocations(templateId, { locationIds: ids, locations: counted, copies })
        : await api.labelTemplates.print(templateId, { itemIds: ids, items: counted, copies });
    if (error) {
      throw new Error(t("components.label_template.toast.print_failed"));
    }
    return data;
  }

  return { printLabels };
}

/**
 * Composable for quick printing with the default template, sent to the
 * server-configured label printer. Available when a default template is chosen
 * and the server has a print command configured.
 */
export function useQuickPrint() {
  const preferences = useViewPreferences();
  const { t } = useI18n();
  const { printLabels } = useDirectPrint();
  const { labelPrinting } = useServerLabelPrinting();
  const { templates } = useLabelTemplates();
  const { find: findPreset } = useLabelPresetLookup();

  // Get the default template ID from user preferences
  const defaultTemplateId = computed(() => preferences.value.defaultTemplateId);

  // The saved preference may point at a template that was deleted since, or
  // the list may still be loading; quick print needs a template it can see.
  const defaultTemplate = computed(() => templates.value?.find(item => item.id === defaultTemplateId.value) ?? null);

  // The server prints one label at a time, so a sheet template (Avery and the
  // like) cannot be quick printed; the print dialog offers PDF instead.
  const defaultIsSheet = computed(() => findPreset(defaultTemplate.value?.preset)?.kind === "sheet");

  const isQuickPrintAvailable = computed(() => labelPrinting.value && !!defaultTemplate.value && !defaultIsSheet.value);

  /**
   * Prints labels with the default template on the server's label printer.
   * @returns true if print was initiated, false if quick print is unavailable
   */
  async function quickPrint(target: LabelTarget, ids: string[]): Promise<boolean> {
    if (!isQuickPrintAvailable.value || !defaultTemplateId.value) {
      return false;
    }

    const result = await printLabels(defaultTemplateId.value, target, ids);
    if (!result?.success) {
      throw new Error(result?.message || t("components.label_template.toast.print_failed"));
    }
    return true;
  }

  return {
    labelPrinting,
    defaultTemplateId,
    isQuickPrintAvailable,
    quickPrint,
  };
}
