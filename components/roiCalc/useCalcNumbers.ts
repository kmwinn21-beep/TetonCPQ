'use client';

/**
 * A signed-in person's numbers on the deal room's ROI calculator: loaded once, changed in the browser straight away,
 * and saved a moment after they stop (so dragging a slider is one save). The first-visit welcome is remembered on
 * this device.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Overrides } from '@/lib/roiCalc/calc';

export function useCalcNumbers(token: string, enabled: boolean) {
  const [state, setState] = useState<{ resourceId: number; lockPerf: boolean; canEdit: boolean; name: string | null } | null>(null);
  const [overrides, setOverrides] = useState<Overrides>({});
  const [welcomed, setWelcomed] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<Overrides | null>(null);
  useEffect(() => {
    if (!enabled) return;
    void fetch(`/api/share/${token}/calculator`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { calc: { resourceId: number; lockPerf: boolean; canEdit?: boolean; overrides: Overrides; name?: string | null } | null } | null) => {
        if (!j?.calc) return;
        setState({ resourceId: j.calc.resourceId, lockPerf: j.calc.lockPerf, canEdit: j.calc.canEdit !== false, name: j.calc.name ?? null });
        setOverrides(j.calc.overrides ?? {});
        try {
          setWelcomed(localStorage.getItem(`teton-calc-welcome-${token}`) === '1' || Object.keys(j.calc.overrides ?? {}).length > 0);
        } catch {
          setWelcomed(Object.keys(j.calc.overrides ?? {}).length > 0);
        }
      });
  }, [token, enabled]);
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const o = pending.current;
    pending.current = null;
    if (o) void fetch(`/api/share/${token}/calculator`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ overrides: o }), keepalive: true }).catch(() => {});
  }, [token]);
  const change = useCallback(
    (o: Overrides) => {
      setOverrides(o);
      pending.current = o;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, 800);
    },
    [flush],
  );
  // Leaving the page saves what's waiting.
  useEffect(() => {
    const f = () => flush();
    window.addEventListener('pagehide', f);
    return () => (window.removeEventListener('pagehide', f), f());
  }, [flush]);
  const doneWelcome = useCallback(() => {
    setWelcomed(true);
    try {
      localStorage.setItem(`teton-calc-welcome-${token}`, '1');
    } catch {
      /* private mode */
    }
  }, [token]);
  return { ready: !!state, resourceId: state?.resourceId ?? null, lockPerf: state?.lockPerf ?? false, canEdit: state?.canEdit ?? true, name: state?.name ?? null, overrides, change, welcome: !welcomed, doneWelcome };
}
export type CalcNumbers = ReturnType<typeof useCalcNumbers>;
