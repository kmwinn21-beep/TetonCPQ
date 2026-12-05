'use client';

/**
 * The + Add panel's previews: one proposal page as it would look with the item added, scaled down. For a section,
 * row or element the view moves to it and rings it, so what's being added is what you see.
 */
import { Component, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Addable } from './ProposalSections';

/** A Letter page's width in CSS pixels (8.5in). */
export const PAGE_W = 816;
/** Its height (11in), for whole-page thumbnails. */
export const PAGE_H = 1056;

/** A preview that fails to draw shows nothing rather than taking the proposal down with it. */
class PreviewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <p className="p-4 text-center text-[11px] text-teton-ui-gray">No preview for this one.</p> : this.props.children;
  }
}

const esc = (s: string) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(s) : s);

/** The element in the preview that the item adds (none: the whole page). */
function targetIn(root: HTMLElement, go: Addable['go']): HTMLElement | null {
  if (go.fig) return root.querySelector<HTMLElement>(`[data-fig="${esc(go.fig)}"]`);
  if (go.table) return root.querySelector<HTMLElement>(`table[data-rtable="${esc(go.table)}"]`);
  if (go.block) return root.querySelector<HTMLElement>(`[data-bc-block="${esc(go.block)}"]`);
  return null;
}

/**
 * The page at `width` pixels wide, `height` tall: the top of the page, or (for something on a page) the part of the
 * page around it, ringed in blue.
 */
export function PagePeek({ page, go, width, height }: { page: ReactNode; go: Addable['go']; width: number; height: number }) {
  const scale = width / PAGE_W;
  const inner = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState<{ y: number; top: number; h: number; left: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const root = inner.current;
    if (!root) return;
    // Nothing to read from a preview: keep it out of the tab order and away from screen readers.
    root.setAttribute('inert', '');
    const find = () => {
      const t = targetIn(root, go);
      if (!t) return setFocus(null);
      const r = root.getBoundingClientRect();
      const b = t.getBoundingClientRect();
      const top = (b.top - r.top) / scale;
      const h = b.height / scale;
      const left = (b.left - r.left) / scale;
      const w = b.width / scale;
      // Put it a little below the top of the window (or centered, when it's short), without running past the page.
      const view = height / scale;
      const want = h < view - 80 ? top - (view - h) / 2 : top - 40;
      const max = Math.max(0, root.scrollHeight / 1 - view);
      setFocus({ y: Math.max(0, Math.min(want, max)), top, h, left, w });
    };
    find();
    // Pictures and plans load a moment later and can move it.
    const id = window.setTimeout(find, 250);
    return () => window.clearTimeout(id);
  }, [go, scale, height, page]);
  return (
    <div className="relative overflow-hidden rounded-md border border-teton-off-white bg-[#FBF8F3]" style={{ width, height }} aria-hidden="true">
      <div ref={inner} className="bc-doc bc-peek absolute left-0 top-0 origin-top-left pointer-events-none select-none" style={{ width: PAGE_W, transform: `scale(${scale}) translateY(${-(focus?.y ?? 0)}px)` }}>
        <PreviewBoundary>{page}</PreviewBoundary>
        {focus && <div className="absolute rounded-md ring-[6px] ring-[#3F8CEA]/80" style={{ top: focus.top - 10, left: focus.left - 10, width: focus.w + 20, height: focus.h + 20 }} />}
      </div>
    </div>
  );
}
