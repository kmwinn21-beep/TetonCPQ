'use client';

/**
 * Edit the customer's estimated resource allocation: one card per role
 * (chosen from the defaults or typed in, never twice), the implementation
 * stages it works in, and hours plus a short note per stage. Used on the deal
 * page and in the proposal's inputs panel.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { normalizePlan, type ImplementationPlan } from '@/lib/quote/implementationPlan';
import {
  addDefaultRoles,
  addRole,
  MAX_ROLE_DESC,
  allocationTable,
  availableRoles,
  defaultStages,
  fmtHours,
  moveRole,
  normalizeResources,
  removeRole,
  roleTaken,
  setEffort,
  toggleStage,
  updateRole,
  type ResourceRole,
  type Resources,
  type RoleDefault,
} from '@/lib/quote/resources';
import { useTypes } from '@/lib/types/client';
import { NumInput } from '@/components/form/NumInput';
import { stageColor } from './ImplementationGantt';
import { canAutoFocus } from '@/lib/client/focus';
import { SwipeSheet, usePhone } from '@/components/form/SwipeSheet';

const iconBtn = 'w-7 h-7 flex items-center justify-center rounded-md text-teton-ui-gray hover:bg-teton-off-white hover:text-teton-ink disabled:opacity-30 disabled:hover:bg-transparent';
const CUSTOM = '__custom__';

export function ResourcesEditor({
  resources: raw,
  plan: planInput,
  onChange,
  compact = false,
  drawer = false,
}: {
  resources: Resources;
  plan: ImplementationPlan;
  onChange: (r: Resources) => void;
  compact?: boolean;
  /** Deal page: roles as table rows; a role opens in a drawer to edit. */
  drawer?: boolean;
}) {
  const rs = normalizeResources(raw);
  // The role list from Settings → Types (active ones, in order).
  const roleOpts = useTypes().roles.filter((o) => o.active);
  const roleNames = roleOpts.map((o) => o.name);
  const defaultOf = (name: string) => roleOpts.find((o) => o.name.toLowerCase() === name.trim().toLowerCase());
  // The roles marked "Default on new deals" (Settings → Types), for the Default roles button.
  const defaults: RoleDefault[] = roleOpts.filter((o) => o.meta.defaultOn).map((o) => ({ name: o.name, builtin: o.builtin, description: o.meta.description, hours: o.meta.hours }));
  const [defOpen, setDefOpen] = useState(false);
  // Rows just added by Default roles: tinted for a moment. The roles before, for Undo.
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [undo, setUndo] = useState<{ before: Resources; msg: string } | null>(null);
  useEffect(() => {
    if (!fresh.size) return;
    const t = setTimeout(() => setFresh(new Set()), 1600);
    return () => clearTimeout(t);
  }, [fresh]);
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 10000);
    return () => clearTimeout(t);
  }, [undo]);
  const applyDefaults = (reset: string[]) => {
    const before = rs;
    const r = addDefaultRoles(rs, defaults, plan, reset);
    onChange(r.resources);
    setDefOpen(false);
    setFresh(new Set(r.resources.filter((x) => !before.some((y) => y.id === x.id) || r.reset.includes(x.role)).map((x) => x.id)));
    const parts = [r.added.length ? `Added ${r.added.length} default ${r.added.length === 1 ? 'role' : 'roles'}` : '', r.reset.length ? `${r.added.length ? 'reset' : 'Reset'} ${r.reset.length}` : ''].filter(Boolean);
    if (parts.length) setUndo({ before, msg: parts.join(', ') });
  };
  // The description as typed (normalizing each keystroke would eat the space before the next word).
  const rawDesc = (r: ResourceRole) => (Array.isArray(raw) ? raw.find((x) => x.id === r.id)?.description : undefined) ?? r.description ?? '';
  const plan = normalizePlan(planInput);
  const totals = allocationTable(rs, plan);
  const [typing, setTyping] = useState<Record<string, string>>({}); // custom role names being typed, by card
  const [error, setError] = useState<{ id: string; msg: string } | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focus) return;
    if (canAutoFocus()) rootRef.current?.querySelector<HTMLElement>(`[data-role-card="${focus}"] select, [data-role-card="${focus}"] input`)?.focus();
    setFocus(null);
  }, [focus]);

  const safe = (fn: () => Resources, id: string) => {
    try {
      onChange(fn());
      setError(null);
    } catch (e) {
      setError({ id, msg: e instanceof Error ? e.message : 'Not allowed' });
    }
  };

  const card = (r: (typeof rs)[number], i: number, inDrawer = false) => {
          const hours = totals.rows.find((x) => x.id === r.id)?.total ?? 0;
          const options = availableRoles(rs, r.id, roleNames);
          const isTyping = r.id in typing;
          return (
            <li key={r.id} data-role-card={r.id} className={inDrawer ? '' : `rounded-lg border border-teton-off-white px-3 py-2.5 transition-colors duration-700 motion-reduce:transition-none ${fresh.has(r.id) ? 'bg-[#F5F2FD]' : ''}`}>
              <div className="flex flex-wrap items-end gap-2">
                <div className={compact || inDrawer ? 'flex-1 min-w-[12rem]' : 'w-72'}>
                  <span className="eyebrow">Title / department{r.custom ? ' · custom' : ''}</span>
                  {isTyping || (r.custom && r.role) ? (
                    <input
                      className="input-field py-1.5"
                      value={isTyping ? typing[r.id] : r.role}
                      placeholder="Type a role or department"
                      aria-label={`Role ${i + 1} name`}
                      autoFocus={isTyping && canAutoFocus()}
                      onChange={(e) => setTyping((t) => ({ ...t, [r.id]: e.target.value }))}
                      onFocus={() => !isTyping && setTyping((t) => ({ ...t, [r.id]: r.role }))}
                      onBlur={() => {
                        const name = (typing[r.id] ?? '').replace(/\s+/g, ' ').trim();
                        // A duplicate keeps the box open with the typing, so it can be fixed.
                        if (name && roleTaken(rs, name, r.id)) {
                          setError({ id: r.id, msg: `${name} is already listed. Each role appears once; add stages to it instead.` });
                          return;
                        }
                        setTyping(({ [r.id]: _drop, ...rest }) => rest);
                        if (name) safe(() => updateRole(rs, r.id, { role: name, custom: true }), r.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                        if (e.key === 'Escape') setTyping(({ [r.id]: _drop, ...rest }) => rest);
                      }}
                    />
                  ) : (
                    <select
                      className="input-field py-1.5"
                      value={r.role}
                      aria-label={`Role ${i + 1}`}
                      onChange={(e) => {
                        if (e.target.value === CUSTOM) setTyping((t) => ({ ...t, [r.id]: '' }));
                        else {
                          const role = e.target.value;
                          const o = roleOpts.find((x) => x.name === role);
                          // A role picked on an empty card starts with its default hours (Settings → Types).
                          const empty = !Object.values(r.stages).some((x) => x.hours > 0);
                          // So does its description, when the card has none yet.
                          const desc = !r.description && o?.meta.description ? { description: o.meta.description } : {};
                          safe(() => {
                            const next = updateRole(rs, r.id, { role, custom: false, ...desc });
                            return empty && o?.meta.hours ? next.map((x) => (x.id === r.id ? { ...x, stages: defaultStages(o.meta.hours, plan) } : x)) : next;
                          }, r.id);
                        }
                      }}
                    >
                      <option value="" disabled>
                        Choose a role…
                      </option>
                      {r.role && !options.includes(r.role as (typeof options)[number]) && <option value={r.role}>{r.role}</option>}
                      {options.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                      <option value={CUSTOM}>+ Add custom role…</option>
                    </select>
                  )}
                </div>
                {r.custom && r.role && !isTyping && (
                  <button type="button" className="btn-ghost text-xs mb-1" onClick={() => safe(() => updateRole(rs, r.id, { role: '', custom: false }), r.id)}>
                    Pick from list
                  </button>
                )}
                <span className="ml-auto mb-1.5 text-sm font-semibold tabular-nums">{fmtHours(hours)}</span>
                <span className="flex items-center mb-0.5">
                  <button type="button" className={iconBtn} disabled={i === 0} onClick={() => onChange(moveRole(rs, r.id, -1))} aria-label={`Move ${r.role || 'role'} up`} title="Move up">
                    ↑
                  </button>
                  <button type="button" className={iconBtn} disabled={i === rs.length - 1} onClick={() => onChange(moveRole(rs, r.id, 1))} aria-label={`Move ${r.role || 'role'} down`} title="Move down">
                    ↓
                  </button>
                  <button type="button" className={iconBtn} onClick={() => onChange(removeRole(rs, r.id))} aria-label={`Remove ${r.role || 'role'}`} title="Remove this role">
                    ✕
                  </button>
                </span>
              </div>
              {error?.id === r.id && <p className="text-xs mt-1 rounded bg-teton-red/30 px-2 py-0.5">{error.msg}</p>}

              {r.role && (() => {
                const d = defaultOf(r.role)?.meta.description ?? '';
                const typed = rawDesc(r);
                return (
                  <div className="mt-2">
                    <label className="eyebrow" htmlFor={`role-desc-${r.id}`}>Description</label>
                    <textarea
                      id={`role-desc-${r.id}`}
                      className="input-field py-1.5 min-h-[64px] leading-relaxed"
                      rows={compact || inDrawer ? 3 : 2}
                      maxLength={MAX_ROLE_DESC}
                      value={typed}
                      placeholder="What this role does during implementation"
                      onChange={(ev) => onChange((Array.isArray(raw) && raw.length ? raw : rs).map((x) => (x.id === r.id ? { ...x, description: ev.target.value } : x)))}
                      onBlur={() => onChange(normalizeResources(raw))}
                    />
                    {d && (
                      <span className="block mt-1 text-[11.5px] text-teton-ui-gray">
                        {!typed.trim() ? (
                          <>
                            No description ·{' '}
                            <button type="button" className="underline hover:text-teton-ink" onClick={() => onChange(updateRole(rs, r.id, { description: d }))}>
                              Use the default
                            </button>
                          </>
                        ) : typed.replace(/\s+/g, ' ').trim() === d ? (
                          <>
                            <span className="font-semibold text-[#6E5BD0]">From Settings</span> · edits here change this deal only.
                          </>
                        ) : (
                          <>
                            Edited for this deal ·{' '}
                            <button type="button" className="underline hover:text-teton-ink" onClick={() => onChange(updateRole(rs, r.id, { description: d }))}>
                              Reset to default
                            </button>
                          </>
                        )}
                      </span>
                    )}
                  </div>
                );
              })()}

              <div className="mt-2">
                <span className="eyebrow">Stages involved</span>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Stages for ${r.role || `role ${i + 1}`}`}>
                  {plan.order.map((sid) => {
                    const on = sid in r.stages;
                    return (
                      <button
                        key={sid}
                        type="button"
                        aria-pressed={on}
                        onClick={() => onChange(toggleStage(rs, r.id, sid))}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                          on ? 'border-teton-near-black bg-teton-near-black text-white' : 'border-teton-pale-gray bg-white text-teton-dark-gray hover:border-teton-light-gray'
                        }`}
                      >
                        <span className="w-2 h-2 rounded-sm" style={{ background: stageColor(sid, plan.order) }} aria-hidden="true" />
                        {plan.stages[sid].name}
                        {on && <span aria-hidden="true">✓</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              {plan.order.some((sid) => sid in r.stages) && (
                <div className="mt-2 divide-y divide-teton-off-white border-t border-teton-off-white">
                  {plan.order
                    .filter((sid) => sid in r.stages)
                    .map((sid, k) => {
                      const e = r.stages[sid];
                      return (
                        <div key={sid} className={`py-2 grid gap-2 items-start ${compact || inDrawer ? 'grid-cols-[minmax(0,1fr)_5rem]' : 'grid-cols-[12rem_6rem_minmax(0,1fr)]'}`}>
                          <span className="flex items-center gap-2 pt-2 text-sm font-medium">
                            <span className="w-2.5 h-2.5 rounded-sm" style={{ background: stageColor(sid, plan.order) }} aria-hidden="true" />
                            {plan.stages[sid].name}
                          </span>
                          <div>
                            {k === 0 && !compact && !inDrawer && <span className="eyebrow">Hours</span>}
                            <NumInput value={e.hours} onChange={(v) => onChange(setEffort(rs, r.id, sid, { hours: v ?? 0 }))} min={0} max={999} suffix="hrs" aria-label={`${r.role || 'Role'} hours in ${plan.stages[sid].name}`} />
                          </div>
                          <div className={compact || inDrawer ? 'col-span-2' : ''}>
                            {k === 0 && !compact && !inDrawer && <span className="eyebrow">What they’ll do</span>}
                            <input
                              className="input-field py-1.5"
                              // Show the note as typed (normalizing on each keystroke would eat the space before the next word).
                              value={(Array.isArray(raw) ? raw.find((x) => x.id === r.id)?.stages?.[sid]?.note : undefined) ?? e.note}
                              placeholder="What this role does in this stage"
                              aria-label={`${r.role || 'Role'} note for ${plan.stages[sid].name}`}
                              onChange={(ev) =>
                                onChange(
                                  (Array.isArray(raw) && raw.length ? raw : rs).map((x) =>
                                    x.id === r.id ? { ...x, stages: { ...x.stages, [sid]: { ...(x.stages?.[sid] ?? e), note: ev.target.value } } } : x,
                                  ),
                                )
                              }
                              onBlur={() => onChange(normalizeResources(raw))}
                            />
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </li>
          );
          };

  return (
    <div ref={rootRef}>
      {drawer ? (
        <RoleTable rs={rs} plan={plan} totals={totals} onOpen={setOpenId} fresh={fresh} />
      ) : (
        <ol className="space-y-2.5">{rs.map((r, i) => card(r, i))}</ol>
      )}
      {drawer && (
        <RoleDrawer open={!!openId && rs.some((r) => r.id === openId)} onClose={() => setOpenId(null)} title={rs.find((r) => r.id === openId)?.role || 'New role'}>
          {(() => {
            const i = rs.findIndex((r) => r.id === openId);
            return i >= 0 ? <ol>{card(rs[i], i, true)}</ol> : null;
          })()}
        </RoleDrawer>
      )}
      {rs.length === 0 && <p className="hint">No roles yet. Add the customer’s roles that take part in implementation, with their hours per stage.</p>}
      <div className="flex flex-wrap items-center gap-3 mt-2.5">
        <button
          type="button"
          className="btn-secondary py-1 text-xs"
          onClick={() => {
            const r = addRole(rs);
            setFocus(r.id);
            onChange(r.resources);
            if (drawer) setOpenId(r.id);
          }}
        >
          + Add role
        </button>
        <DefaultRolesButton rs={rs} defaults={defaults} open={defOpen} setOpen={setDefOpen} onApply={applyDefaults} />
        {rs.length > 0 && (
          <span className="text-xs text-teton-ui-gray">
            {totals.rows.length} {totals.rows.length === 1 ? 'role' : 'roles'} · <b className="text-teton-ink">{fmtHours(totals.total)}</b> total
          </span>
        )}
        {undo && (
          <span role="status" className="inline-flex items-center gap-2 rounded-[10px] bg-teton-ink px-3 py-1.5 text-[12px] text-white [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
            {undo.msg} ·
            <button type="button" className="font-semibold text-[#BDB3F0] hover:text-white" onClick={() => (onChange(undo.before), setUndo(null), setFresh(new Set()))}>
              Undo
            </button>
          </span>
        )}
      </div>
    </div>
  );
}

/** Deal page: one row per role (hours, the stages it works in, its busiest stage); click to edit in the drawer. */
function RoleTable({ rs, plan, totals, onOpen, fresh }: { rs: Resources; plan: ReturnType<typeof normalizePlan>; totals: ReturnType<typeof allocationTable>; onOpen: (id: string) => void; fresh: Set<string> }) {
  if (!rs.length) return null;
  return (
    <div className="rounded-[14px] border border-[#ECE8DF] bg-white overflow-hidden">
      <div className="hidden sm:grid grid-cols-[30px_minmax(0,1.5fr)_64px_minmax(120px,1fr)_minmax(120px,1fr)] gap-3 items-center px-4 h-9 border-b border-[#ECE8DF] text-[10.5px] font-semibold uppercase tracking-[.12em] text-[#8A919C]">
        <span /><span>Role</span><span className="text-right">Hours</span><span>Stages ({plan.order.length})</span><span>Busiest stage</span>
      </div>
      {rs.map((r) => {
        const row = totals.rows.find((x) => x.id === r.id);
        const busiest = row ? Object.entries(row.hours).sort((a, b) => b[1] - a[1])[0] : undefined;
        const initials = (r.role || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
        return (
          <button key={r.id} type="button" onClick={() => onOpen(r.id)} className={`w-full grid grid-cols-[30px_minmax(0,1fr)_56px] sm:grid-cols-[30px_minmax(0,1.5fr)_64px_minmax(120px,1fr)_minmax(120px,1fr)] gap-3 items-center px-4 py-2.5 border-b border-[#F1EEE7] last:border-b-0 text-left transition-colors duration-700 motion-reduce:transition-none ${fresh.has(r.id) ? 'bg-[#F5F2FD]' : 'hover:bg-[#FBFAF7]'}`}>
            <span className="w-[28px] h-[28px] rounded-[8px] bg-[#E0F3F2] text-[#23847E] grid place-items-center text-[10px] font-bold" aria-hidden="true">{initials}</span>
            <span className="min-w-0">
              <b className="block truncate text-[13px] font-semibold">{r.role || 'Choose a role…'}</b>
              <small className="block truncate text-[11.5px] text-[#8A919C]">{r.description || row?.notes.find((n) => n.note)?.note || `${r.custom ? 'Custom role · ' : ''}${Object.keys(r.stages).length} stages`}</small>
            </span>
            <span className="text-right text-[13px] font-semibold tabular-nums">{row?.total ?? 0}</span>
            <span className="max-sm:hidden flex gap-[3px]" aria-label={`${Object.keys(r.stages).length} of ${plan.order.length} stages`}>
              {plan.order.map((sid) => (
                <i key={sid} title={plan.stages[sid].name} className="w-[10px] h-[10px] rounded-[3px]" style={{ background: sid in r.stages ? stageColor(sid, plan.order) : '#ECE8DF' }} />
              ))}
            </span>
            <span className="max-sm:hidden truncate text-[12px] text-[#6B7380]">{busiest ? plan.stages[busiest[0]]?.name : '—'}</span>
          </button>
        );
      })}
    </div>
  );
}

/** The role editor drawer (a bottom sheet on phones); keeps its content while it slides out. */
function RoleDrawer({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const phone = usePhone();
  const [shown, setShown] = useState(open);
  const [leaving, setLeaving] = useState(false);
  const last = useRef<React.ReactNode>(children);
  if (open) last.current = children;
  useEffect(() => {
    if (open) return setShown(true), setLeaving(false);
    if (!shown) return;
    setLeaving(true);
    const t = setTimeout(() => (setShown(false), setLeaving(false)), 200);
    return () => clearTimeout(t);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, onClose]);
  if (phone)
    return (
      <SwipeSheet open={open} onClose={onClose} eyebrow="Resource allocation" title={title}>
        {last.current}
      </SwipeSheet>
    );
  if (!shown) return null;
  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`absolute inset-0 bg-[#1C1F24]/20 transition-opacity duration-200 ${leaving ? 'opacity-0' : 'opacity-100'}`} onClick={onClose} />
      <div className={`absolute right-0 top-0 h-full w-[440px] max-w-full bg-white border-l border-[#ECE8DF] shadow-xl flex flex-col ${leaving ? 'drawer-out' : 'drawer-in'}`}>
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-[#F1EEE7]">
          <div>
            <span className="font-mono text-[11px] text-[#5A6270]">RESOURCE ALLOCATION</span>
            <p className="text-[17px] font-bold">{title}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-full bg-[#F1EEE8] text-[#5A6270] grid place-items-center hover:bg-[#E9E4DB]">✕</button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{last.current}</div>
        <div className="border-t border-[#ECE8DF] px-5 py-3 flex justify-end">
          <button type="button" onClick={onClose} className="h-9 rounded-[10px] bg-teton-ink px-4 text-[12.5px] font-semibold text-white">Done</button>
        </div>
      </div>
    </div>
  );
}

/**
 * "Default roles": adds the roles marked "Default on new deals" in Settings → Types, with their description and
 * hours. A confirm lists them first (roles already on the deal are left alone unless the rep ticks reset). A popover
 * under the button; a bottom sheet on phones.
 */
function DefaultRolesButton({ rs, defaults, open, setOpen, onApply }: { rs: Resources; defaults: RoleDefault[]; open: boolean; setOpen: (o: boolean) => void; onApply: (reset: string[]) => void }) {
  const phone = usePhone();
  const [reset, setReset] = useState(false);
  const has = (n: string) => roleTaken(rs, n);
  const here = defaults.filter((d) => has(d.name));
  const toAdd = defaults.filter((d) => !has(d.name));
  const all = defaults.length > 0 && toAdd.length === 0;
  const hrs = (d: RoleDefault) => Object.values(d.hours ?? {}).reduce((a, b) => a + b, 0);
  useEffect(() => {
    if (!open) setReset(false);
  }, [open]);
  const box = useRef<HTMLSpanElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  // Floats over the page (the section around it clips): under the button, or above it when there's no room below.
  const [at, setAt] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  useLayoutEffect(() => {
    if (!open || phone) return;
    const place = () => {
      const b = box.current?.getBoundingClientRect();
      if (!b) return;
      const h = pop.current?.offsetHeight ?? 320;
      const left = Math.max(8, Math.min(b.left, window.innerWidth - 348));
      setAt(window.innerHeight - b.bottom >= h + 16 || b.top < h + 16 ? { left, top: b.bottom + 8 } : { left, bottom: window.innerHeight - b.top + 8 });
    };
    place();
    const id = requestAnimationFrame(place);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => (cancelAnimationFrame(id), window.removeEventListener('scroll', place, true), window.removeEventListener('resize', place));
  }, [open, phone]);
  useEffect(() => {
    if (!open || phone) return;
    const off = (e: PointerEvent) => !box.current?.contains(e.target as Node) && !pop.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', off);
    window.addEventListener('keydown', esc);
    return () => (document.removeEventListener('pointerdown', off), window.removeEventListener('keydown', esc));
  }, [open, phone, setOpen]);
  // Keep showing the popover while it fades out.
  const [shown, setShown] = useState(open);
  useEffect(() => {
    if (open) return setShown(true);
    const t = setTimeout(() => setShown(false), 150);
    return () => clearTimeout(t);
  }, [open]);
  const go = () => onApply(reset ? here.map((d) => d.name) : []);
  const label = toAdd.length ? `Add ${toAdd.length} ${toAdd.length === 1 ? 'role' : 'roles'}${reset && here.length ? `, reset ${here.length}` : ''}` : `Reset ${here.length} ${here.length === 1 ? 'role' : 'roles'}`;
  const body = (
    <>
      {toAdd.length > 0 || here.length > 0 ? (
        <ul className="mb-2.5 rounded-[10px] border border-[#F0EDE6] divide-y divide-[#F0EDE6]">
          {defaults.map((d) => (
            <li key={d.name} className={`flex justify-between gap-2 px-2.5 py-1.5 text-[12.5px] ${has(d.name) ? 'text-teton-ui-gray' : ''}`}>
              <span className="truncate">{d.name}</span>
              <span className="shrink-0 text-[11.5px] text-teton-ui-gray">{has(d.name) ? 'already here' : hrs(d) ? fmtHours(hrs(d)) : 'no hours'}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {here.length > 0 && (
        <label className="mb-3 flex items-start gap-2 text-[12px] leading-snug text-teton-dark-gray cursor-pointer">
          <input type="checkbox" className="mt-0.5 w-4 h-4 accent-[#2F62C8]" checked={reset} onChange={(e) => setReset(e.target.checked)} />
          <span>Also reset {here.length === 1 ? here[0].name : `the ${here.length} already here`} to {here.length === 1 ? 'its' : 'their'} default hours and description</span>
        </label>
      )}
    </>
  );
  const disabled = !toAdd.length && !reset;
  return (
    <span ref={box} className="relative">
      <button
        type="button"
        className="btn-secondary py-1 text-xs inline-flex items-center gap-1.5 max-sm:min-h-[40px]"
        aria-expanded={open}
        disabled={!defaults.length}
        title={defaults.length ? undefined : 'No roles are marked “Default on new deals” in Settings → Types → Customer roles'}
        onClick={() => setOpen(!open)}
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
        Default roles{all ? ' ✓' : ''}
      </button>
      {phone ? (
        <SwipeSheet open={open} onClose={() => setOpen(false)} eyebrow="Resource allocation" title="Add the default roles">
          <p className="mb-2.5 text-[12px] text-teton-ui-gray">With their hours and descriptions from Settings.</p>
          {body}
          <button type="button" className="w-full h-11 rounded-[10px] bg-teton-ink text-[13px] font-semibold text-white disabled:opacity-40" disabled={disabled} onClick={go}>
            {label}
          </button>
        </SwipeSheet>
      ) : (
        shown &&
        at &&
        createPortal(
          <div
            ref={pop}
            role="dialog"
            aria-label="Add the default roles"
            style={at}
            className={`fixed z-[70] w-[340px] rounded-[14px] border border-[#ECE8DF] bg-white p-3.5 shadow-[0_12px_32px_rgba(0,0,0,.16)] origin-top-left transition-[opacity,transform] duration-150 motion-reduce:transition-none ${open ? 'opacity-100 scale-100 [animation:fadeScale_.15s_ease-out] motion-reduce:[animation:none]' : 'opacity-0 scale-[.97]'}`}
          >
            <p className="text-[13.5px] font-semibold">Add the default roles</p>
            <p className="mt-0.5 mb-2.5 text-[12px] leading-snug text-teton-ui-gray">From Settings → Types → Customer roles, with their hours and descriptions.</p>
            {body}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary py-1 text-xs" onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button type="button" className="h-[30px] rounded-[9px] bg-teton-ink px-3 text-[12px] font-semibold text-white disabled:opacity-40" disabled={disabled} onClick={go}>
                {label}
              </button>
            </div>
          </div>,
          document.body,
        )
      )}
    </span>
  );
}
