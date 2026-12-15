/**
 * Recharts takes literal color strings (not Tailwind classes), so the field-station tokens
 * are mirrored here as hex. Shared by the Training + Results charts so they read as one
 * instrument rather than two ad-hoc palettes. Keep in sync with the @theme block in index.css.
 */
export const CHART = {
  grid: "#33352C", // traitform-border
  axis: "#8C9082", // traitform-muted
  tooltipBg: "#20211B", // traitform-panel
  tooltipBorder: "#33352C", // traitform-border
  legendText: "#E7E5DC", // traitform-fg
} as const;

/** On-brand, visually distinct series palette: SI green + persimmon + the season scale +
 *  the detection blue. Cycled for charts with many series. */
export const CHART_LINE_COLORS = [
  "#507754", // SI green
  "#E6976B", // persimmon
  "#7FA96A", // canopy
  "#C9A24B", // late-summer gold
  "#00BFFF", // detection blue
  "#B48EAD", // muted mauve
  "#7E9CB9", // slate blue
  "#5B6B6A", // dormant gray-green
];
