'use client';

import { useCallback, useLayoutEffect, useRef, useState } from 'react';

/**
 * A row of mutually exclusive buttons with a selection pill that slides to the
 * chosen one. Children are plain buttons marked aria-checked / aria-pressed
 * (or radio inputs followed by their label span); the chosen one should have
 * no background of its own, since the pill supplies it.
 */
export function SegGroup({ className = '', thumbClass = 'bg-brand-secondary', label, role = 'radiogroup', children }: { className?: string; thumbClass?: string; label?: string; role?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  type Box = { left: number; top: number; width: number; height: number };
  const [box, setBox] = useState<Box | null>(null);
  const [ready, setReady] = useState(false);
  // Where the pill is now. Measuring compares against this and sets state only on a real move, so a measurement never
  // schedules a render by itself (a functional setState after every render can loop until React gives up).
  const at = useRef<Box | null>(null);
  const place = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const on = el.querySelector<HTMLElement>('[aria-checked="true"], [aria-pressed="true"], [role="tab"][aria-selected="true"], input:checked + *');
    let next: Box | null = null;
    if (on) {
      const a = el.getBoundingClientRect();
      const b = on.getBoundingClientRect();
      next = { left: b.left - a.left - el.clientLeft, top: b.top - a.top - el.clientTop, width: b.width, height: b.height };
    }
    const prev = at.current;
    const same = (x: number, y: number) => Math.abs(x - y) < 0.5;
    if (prev === next || (prev && next && same(prev.left, next.left) && same(prev.top, next.top) && same(prev.width, next.width) && same(prev.height, next.height))) return;
    at.current = next;
    setBox(next);
  }, []);

  // After each render: the chosen option may have changed.
  useLayoutEffect(place);
  // Once: follow size changes, attribute flips made outside React, and radio inputs.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Animate only after the first placement, so the pill doesn't slide in on load.
    const t = requestAnimationFrame(() => setReady(true));
    const ro = new ResizeObserver(place);
    ro.observe(el);
    const mo = new MutationObserver(place);
    mo.observe(el, { subtree: true, attributes: true, attributeFilter: ['aria-checked', 'aria-pressed', 'aria-selected', 'class'] });
    el.addEventListener('change', place);
    return () => {
      cancelAnimationFrame(t);
      ro.disconnect();
      mo.disconnect();
      el.removeEventListener('change', place);
    };
  }, [place]);

  return (
    <div ref={ref} role={role} aria-label={label} className={`relative isolate ${className}`}>
      {box && (
        <span
          aria-hidden="true"
          className={`absolute -z-10 rounded-md shadow-sm ${thumbClass} ${ready ? 'transition-all duration-200 ease-out motion-reduce:transition-none' : ''}`}
          style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
        />
      )}
      {children}
    </div>
  );
}
