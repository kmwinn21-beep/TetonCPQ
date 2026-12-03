'use client';

/**
 * The Settings → Types lists in the browser: one copy shared by every picker on the page (see ./store).
 */
import { useEffect, useSyncExternalStore } from 'react';
import { defaultTypes, type ListKey, type OptionMeta, type TypeOption, type TypesSnapshot } from './lists';
import { setTypes, subscribeTypes, typesNow } from './store';

export { setTypes, typesNow };

let loading: Promise<void> | null = null;

export function loadTypes(force = false): Promise<void> {
  if (force) loading = null;
  loading ??= fetch('/api/types', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: TypesSnapshot | null) => {
      if (j) setTypes({ ...defaultTypes(), ...j });
    })
    .catch(() => {
      loading = null;
    });
  return loading;
}

/** Every list (loads them once per page). */
export function useTypes(): TypesSnapshot {
  useEffect(() => {
    void loadTypes();
  }, []);
  return useSyncExternalStore(subscribeTypes, typesNow, typesNow);
}

/** Active options of one list, in order. */
export function useActive(list: ListKey): TypeOption[] {
  return useTypes()[list].filter((o) => o.active);
}

/** Saves an option for everyone (anyone signed in may) and returns it as stored. */
export async function savePermanentOption(list: ListKey, name: string, meta?: OptionMeta): Promise<TypeOption> {
  const r = await fetch('/api/types', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ list, name, meta }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? 'Could not save the option');
  if (j.types) setTypes(j.types);
  return j.option as TypeOption;
}
