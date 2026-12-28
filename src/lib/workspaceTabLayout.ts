/** Presentation-only: keep the current workspace visible, then the leading
 * destinations that fit alongside More. No route or permission logic. */
export function fitWorkspaceTabs(widths: readonly number[], available: number, activeIndex: number, moreWidth = 88, gap = 6): number[] {
  const all = widths.map((_, index) => index);
  if (!widths.length || !Number.isFinite(available) || available <= 0) return all;
  const total = widths.reduce((sum, width) => sum + width, 0) + Math.max(0, widths.length - 1) * gap;
  if (total <= available) return all;
  const selected: number[] = [];
  let remaining = available - moreWidth;
  if (activeIndex >= 0 && activeIndex < widths.length) {
    if (widths[activeIndex] + gap > remaining) return []; // current label shown in the selector
    selected.push(activeIndex);
    remaining -= widths[activeIndex] + gap;
  }
  for (const index of all) {
    if (index === activeIndex) continue;
    if (widths[index] + gap > remaining) break;
    selected.push(index);
    remaining -= widths[index] + gap;
  }
  return selected.sort((a, b) => a - b);
}
