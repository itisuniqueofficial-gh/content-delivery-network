/**
 * Runs inside the page (pass to page.evaluate). Reports horizontal page overflow, elements past
 * the viewport edge, text clipped by a non-scrolling container, and overlapping controls.
 * Deliberate scroll containers (pre, overflow auto or scroll) may scroll internally.
 * @returns {{ overflowX: number, outside: string[], clippedText: string[], overlaps: string[] }}
 */
export function auditLayout() {
  const doc = document.documentElement;
  const describe = (/** @type {Element} */ el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).join('.')}` : ''} "${(el.textContent || '').trim().slice(0, 30)}"`.slice(0, 100);
  const skip = (/** @type {Element} */ el) => Boolean(el.closest('.sr-only, pre, [data-scroll-container]'));
  /** @type {string[]} */
  const outside = [];
  /** @type {string[]} */
  const clippedText = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!el.checkVisibility({ visibilityProperty: true }) || skip(el)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) continue;
    if (rect.right > doc.clientWidth + 1 || rect.left < -1) outside.push(describe(el));
    const style = getComputedStyle(el);
    const hidesX = style.overflowX === 'hidden' || style.overflowX === 'clip' || style.textOverflow === 'ellipsis';
    if (hidesX && el.scrollWidth > el.clientWidth + 1 && (el.textContent || '').trim()) clippedText.push(describe(el));
  }
  const controls = [...document.querySelectorAll('a, button, input, select, textarea, summary')]
    .filter((el) => !el.closest('.sr-only') && el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 0)
    .map((el) => ({ el, rects: [...el.getClientRects()] }));
  /** @type {string[]} */
  const overlaps = [];
  for (let i = 0; i < controls.length; i += 1) {
    for (let j = i + 1; j < controls.length; j += 1) {
      const a = controls[i];
      const b = controls[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      // Compare line boxes, so a link that wraps onto two lines is not one large rectangle.
      const hit = a.rects.some((ra) => b.rects.some((rb) => {
        const x = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const y = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        return x > 2 && y > 2;
      }));
      if (hit) overlaps.push(`${describe(a.el)} / ${describe(b.el)}`);
    }
  }
  return { overflowX: doc.scrollWidth - doc.clientWidth, outside: outside.slice(0, 5), clippedText: clippedText.slice(0, 5), overlaps: overlaps.slice(0, 5) };
}
