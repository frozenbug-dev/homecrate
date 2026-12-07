import type { MaybeRefOrGetter } from "vue";
import { downloadBlob } from "~/lib/download";
import type { LabelRenderOptions, LabelTarget } from "./use-label-templates";

export type LabelPageOptions = Pick<LabelRenderOptions, "pageSize" | "showCutGuides" | "skipLabels">;

/**
 * One print run of labels: copies per entity, and rendering the run to a file,
 * the browser's print dialog or the server's label printer. Shared by the
 * print dialog and the batch print page, which each choose their own
 * destinations and messages.
 */
export function useLabelPrintJob(job: {
  templateId: MaybeRefOrGetter<string>;
  target: MaybeRefOrGetter<LabelTarget>;
  /** Entities to print, in print order */
  ids: MaybeRefOrGetter<string[]>;
  isSheet: MaybeRefOrGetter<boolean>;
  page?: MaybeRefOrGetter<LabelPageOptions>;
}) {
  const { renderLabels } = useLabelTemplateActions();
  const { printLabels } = useDirectPrint();

  const quantities = ref<Record<string, number>>({});
  const getQuantity = (id: string) => quantities.value[id] ?? 1;
  function setQuantity(id: string, qty: number) {
    quantities.value[id] = Math.max(1, Math.min(100, Number.isFinite(qty) ? qty : 1));
  }

  const totalLabels = computed(() => toValue(job.ids).reduce((sum, id) => sum + getQuantity(id), 0));
  /** ids repeated per quantity, so a rendered PDF carries the right number of copies */
  const expandedIds = computed(() => toValue(job.ids).flatMap(id => Array(getQuantity(id)).fill(id) as string[]));
  /** One PDF for sheets and for several labels; a single roll label is an image. */
  const asPdf = computed(() => toValue(job.isSheet) || totalLabels.value > 1);

  function render(format: "png" | "pdf", ids: string[]): Promise<Blob> {
    return renderLabels(toValue(job.templateId), toValue(job.target), ids, { format, ...toValue(job.page) });
  }

  /** The whole run as one file: a PDF with every copy, or a single PNG. */
  async function renderRun() {
    const ext = asPdf.value ? "pdf" : "png";
    const blob = await render(ext, asPdf.value ? expandedIds.value : toValue(job.ids));
    return { blob, ext };
  }

  /** Downloads the run as `<name>-<timestamp>.pdf` or `.png`. */
  async function download(name: string) {
    const { blob, ext } = await renderRun();
    downloadBlob(blob, `${name}-${Date.now()}.${ext}`);
  }

  /** Opens the run in a new tab and starts the browser's print dialog there. */
  async function printInBrowser() {
    const { blob } = await renderRun();
    const url = URL.createObjectURL(blob);
    const printWindow = window.open(url, "_blank");
    if (printWindow) printWindow.onload = () => printWindow.print();
  }

  /** Sends the run to the server's label printer as one job, with a quantity per entity. */
  function sendToPrinter() {
    const entries = toValue(job.ids).map(id => ({ id, quantity: getQuantity(id) }));
    return printLabels(toValue(job.templateId), toValue(job.target), entries);
  }

  return {
    quantities,
    getQuantity,
    setQuantity,
    totalLabels,
    expandedIds,
    asPdf,
    render,
    download,
    printInBrowser,
    sendToPrinter,
  };
}
