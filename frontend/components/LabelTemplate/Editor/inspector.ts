import { computed, shallowRef, triggerRef, watch } from "vue";
import { MM_TO_PX } from "./label-border";

/** Unit the inspector panels show lengths in. */
export type EditorUnit = "mm" | "in";

/** CSS pixels per inch on the editor canvas (96 dpi). */
export const PX_PER_IN = 96;

/**
 * The selected Fabric object as a ref that re-reads it whenever the parent
 * bumps `revision`. Fabric changes objects in place, so the prop alone would
 * not notice an edit made on the canvas.
 */
export function useLiveFabricObject<T>(selected: () => T, revision: () => number | undefined) {
  const object = shallowRef(selected());
  watch(
    () => [selected(), revision()],
    () => {
      object.value = selected();
      triggerRef(object);
    },
    { flush: "sync" }
  );
  return object;
}

/** Converts canvas pixels to the unit a panel shows, with matching precision and input step. */
export function useEditorUnit(unit: () => EditorUnit) {
  const pxPerUnit = computed(() => (unit() === "in" ? PX_PER_IN : MM_TO_PX));
  const decimals = computed(() => (unit() === "in" ? 2 : 1));
  const step = computed(() => (unit() === "in" ? 0.05 : 0.5));
  return { pxPerUnit, decimals, step };
}
