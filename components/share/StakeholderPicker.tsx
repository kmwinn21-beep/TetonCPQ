'use client';

/**
 * Share dialog: who to send to. The deal's stakeholders as tap-to-add chips (a search box once there are more than 8),
 * and "Someone new" for anyone else: first name, last name and email are needed; title and stakeholder type are
 * optional. Someone new is saved to the deal's stakeholders when the link is saved.
 */
import { useMemo, useState } from 'react';
import { fullName, sortStakeholders, typesInOrder, type Stakeholder } from '@/lib/stakeholders';
import { TypePill, TypeToggles, useStakeholderTypes } from '@/components/quote/Stakeholders';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const initials = (s: string) => s.trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '—';
const AVATAR = ['#3A506B', '#6E5BD0', '#2F9E62', '#B55A1E', '#C9A227'];

export interface NewPerson {
  first: string;
  last: string;
  title: string;
  email: string;
  types: string[];
}

export function StakeholderPicker({ stakeholders, selected, canEdit, onToggle, onAdd }: { stakeholders: Stakeholder[]; selected: Set<string>; canEdit: boolean; onToggle: (p: Stakeholder) => void; /** Returns an error to show, or null when added. */ onAdd: (p: NewPerson) => string | null }) {
  const types = useStakeholderTypes();
  const [q, setQ] = useState('');
  const [f, setF] = useState<NewPerson>({ first: '', last: '', title: '', email: '', types: [] });
  const [err, setErr] = useState<string | null>(null);
  const sorted = useMemo(() => sortStakeholders(stakeholders, types.order).map((x) => x.p), [stakeholders, types.order]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? sorted.filter((p) => `${fullName(p)} ${p.email} ${p.title}`.toLowerCase().includes(s)) : sorted;
  }, [sorted, q]);
  const ok = !!(f.first.trim() && f.last.trim() && EMAIL.test(f.email.trim()));
  const add = () => {
    if (!ok) return setErr(!f.first.trim() || !f.last.trim() ? 'Add their first and last name' : 'Check the email address');
    const e = onAdd({ ...f, email: f.email.trim().toLowerCase(), first: f.first.trim(), last: f.last.trim(), title: f.title.trim() });
    if (e) return setErr(e);
    setErr(null);
    setF({ first: '', last: '', title: '', email: '', types: [] });
  };
  const cell = 'h-10 w-full rounded-[10px] border border-[#D5D9DE] px-3 text-[13px] outline-none focus:border-[#3F8CEA] focus:ring-[3px] focus:ring-[#3F8CEA]/15 disabled:bg-teton-almost-white';
  const lab = 'mb-1 block text-[11px] font-semibold text-teton-dark-gray';
  return (
    <div className="mb-2">
      {sorted.length > 0 && (
        <div className="mb-3">
          <p className="mb-1.5 text-[11.5px] font-semibold text-teton-dark-gray">This deal’s stakeholders</p>
          {sorted.length > 8 && <input className={`${cell} mb-2 h-9`} placeholder="Search stakeholders…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search stakeholders" />}
          <div className="flex flex-wrap gap-1.5">
            {shown.map((p, n) => {
              const on = !!p.email && selected.has(p.email.toLowerCase());
              const top = typesInOrder(p, types.order)[0];
              const nm = fullName(p) || p.email || 'Unnamed';
              return (
                <button
                  key={`${p.email}${n}`}
                  type="button"
                  disabled={!canEdit || !p.email}
                  aria-pressed={on}
                  onClick={() => onToggle(p)}
                  title={!p.email ? 'Add an email for them on Deal details first' : on ? `Remove ${nm}` : `Send to ${nm}`}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border py-1 pl-1 pr-2.5 text-[12.5px] font-semibold transition-[background-color,border-color,opacity] duration-200 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50 ${on ? 'border-[#2F78C8] bg-[#EEF5FE]' : 'border-[#E4E0D6] bg-white hover:bg-[#FBFAF7]'}`}
                >
                  <span className="grid h-6 w-6 flex-none place-items-center rounded-full text-[9.5px] font-extrabold text-white" style={{ background: AVATAR[n % AVATAR.length] }} aria-hidden="true">
                    {initials(fullName(p) || p.email)}
                  </span>
                  <span className="max-w-[140px] truncate">{nm}</span>
                  {top && <TypePill o={types.all.find((o) => o.key === top)} small />}
                  {!p.email ? (
                    <span className="text-[10.5px] font-medium text-teton-ui-gray">no email</span>
                  ) : (
                    <span className={`grid h-4 w-4 place-items-center text-[12px] transition-colors duration-200 ${on ? 'text-[#2F78C8]' : 'text-teton-ui-gray'}`} aria-hidden="true">
                      {on ? '✓' : '＋'}
                    </span>
                  )}
                </button>
              );
            })}
            {!shown.length && <p className="text-[12px] text-teton-ui-gray">Nobody matches “{q}”.</p>}
          </div>
          <p className="mt-1.5 text-[11.5px] text-teton-ui-gray">Tap to add or remove. Each person shows their most important type.</p>
        </div>
      )}
      {canEdit && (
        <div className="rounded-xl border border-teton-off-white bg-[#FBFAF7] p-3" onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && (e.preventDefault(), add())}>
          <p className="mb-2 text-[11.5px] font-semibold text-teton-dark-gray">{sorted.length ? 'Someone new' : 'Add someone'}</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="min-w-0">
              <span className={lab}>First name <span className="text-[#B23A26]">*</span></span>
              <input className={cell} value={f.first} maxLength={80} autoComplete="off" onChange={(e) => (setF({ ...f, first: e.target.value }), setErr(null))} />
            </label>
            <label className="min-w-0">
              <span className={lab}>Last name <span className="text-[#B23A26]">*</span></span>
              <input className={cell} value={f.last} maxLength={80} autoComplete="off" onChange={(e) => (setF({ ...f, last: e.target.value }), setErr(null))} />
            </label>
            <label className="min-w-0">
              <span className={lab}>Title <span className="font-normal text-teton-ui-gray">(optional)</span></span>
              <input className={cell} value={f.title} maxLength={120} placeholder="e.g. Executive Director" autoComplete="off" onChange={(e) => setF({ ...f, title: e.target.value })} />
            </label>
            <label className="min-w-0">
              <span className={lab}>Email <span className="text-[#B23A26]">*</span></span>
              <input className={cell} type="email" inputMode="email" value={f.email} maxLength={200} placeholder="name@company.com" autoComplete="off" onChange={(e) => (setF({ ...f, email: e.target.value }), setErr(null))} />
            </label>
          </div>
          <span className={`${lab} mt-2.5`}>Stakeholder type <span className="font-normal text-teton-ui-gray">(optional · pick any)</span></span>
          <TypeToggles size="sm" value={f.types} options={types.active} onChange={(t) => setF({ ...f, types: t })} />
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button type="button" onClick={add} disabled={!ok} className="inline-flex h-9 items-center gap-1 rounded-[10px] bg-teton-ink px-3.5 text-[13px] font-semibold text-white transition-opacity duration-150 hover:bg-black disabled:opacity-40">
              ＋ Add to the list
            </button>
            {err && <span className="text-[12px] text-[#9A2E1C] [animation:fadeIn_.15s_ease-out]" role="alert">{err}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
