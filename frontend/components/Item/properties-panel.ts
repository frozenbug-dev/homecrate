/** Classes shared by the item and template properties panels. */

/** A label/value row: fixed label column, value takes the rest */
export const PANEL_ROW =
  "grid min-h-8 grid-cols-[96px_minmax(0,1fr)] items-center gap-2 [&>dt]:text-muted-foreground [&>dd]:min-w-0";

/** Small caps group heading, without spacing */
export const PANEL_HEADING_TEXT = "text-[11px] font-semibold tracking-wider text-muted-foreground uppercase";

/** Group heading with the gap below it */
export const PANEL_HEADING = `mb-1 ${PANEL_HEADING_TEXT}`;
