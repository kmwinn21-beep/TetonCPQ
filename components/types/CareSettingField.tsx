'use client';

/**
 * A room type's care setting: the four standard ones (they set pricing), the team's custom ones from Settings → Types,
 * the deal's own (kept "just for this deal"), and "+ Add a custom care setting…", which asks whether the new one is
 * permanent or for this deal only. Custom care settings count as assisted living beds.
 */
import { useState } from 'react';
import { SaveOptionPrompt } from './SaveOptionPrompt';
import { savePermanentOption, useTypes } from '@/lib/types/client';
import { byName, cleanName, MAX_NAME } from '@/lib/types/lists';
import type { CareType } from '@/lib/quote/roomTypes';

const ADD = '__add__';

export function CareSettingField({
  id,
  care,
  customCare,
  dealCustoms,
  onChange,
  ariaLabel,
  className = 'input-field py-1.5 text-xs',
}: {
  id?: string;
  care: CareType;
  customCare?: string;
  /** Custom care settings already on this deal's room types. */
  dealCustoms: string[];
  onChange: (v: { care: CareType; customCare?: string }) => void;
  ariaLabel?: string;
  className?: string;
}) {
  const opts = useTypes().careSettings;
  const std = opts.filter((o) => o.builtin);
  const team = opts.filter((o) => !o.builtin && o.active);
  const mine = (customCare ?? '').trim();
  const deal = [...new Set([...dealCustoms, ...(care === 'custom' && mine ? [mine] : [])].map((n) => n.trim()).filter(Boolean))].filter((n) => !byName(opts, n));
  // A retired team option still shows on room types that use it.
  const retired = care === 'custom' && mine ? opts.find((o) => !o.builtin && !o.active && o.name.toLowerCase() === mine.toLowerCase()) : undefined;
  const value = care === 'custom' ? `c:${(byName(opts, mine)?.name ?? mine).toLowerCase()}` : care;
  const [typing, setTyping] = useState(false);
  const [name, setName] = useState('');
  const [pending, setPending] = useState<string | null>(null);

  const pickName = (n: string) => {
    const existing = byName(opts, n);
    if (existing?.builtin) onChange({ care: existing.key as CareType });
    else onChange({ care: 'custom', customCare: existing?.name ?? n });
  };
  const add = () => {
    const n = cleanName(name);
    if (!n) return;
    setTyping(false);
    setName('');
    const existing = byName(opts, n) ?? (deal.find((d) => d.toLowerCase() === n.toLowerCase()) ? { name: deal.find((d) => d.toLowerCase() === n.toLowerCase())! } : null);
    if (existing) pickName(existing.name);
    else setPending(n);
  };

  return (
    <>
      {typing ? (
        <span className="flex items-center gap-1 drawer-in">
          <input
            id={id}
            autoFocus
            className={`${className} min-w-0`}
            value={name}
            maxLength={MAX_NAME}
            placeholder="New care setting"
            aria-label="New custom care setting"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
              if (e.key === 'Escape') {
                e.stopPropagation();
                setTyping(false);
              }
            }}
          />
          <button type="button" className="text-[11px] font-semibold text-[#2F62C8] flex-shrink-0 disabled:opacity-40" disabled={!cleanName(name)} onClick={add}>
            Add
          </button>
          <button type="button" className="text-[11px] text-teton-ui-gray underline flex-shrink-0" onClick={() => setTyping(false)}>
            Cancel
          </button>
        </span>
      ) : (
        <select
          id={id}
          className={className}
          value={value}
          aria-label={ariaLabel}
          onChange={(e) => {
            const v = e.target.value;
            if (v === ADD) return setTyping(true);
            if (v.startsWith('c:')) {
              const n = v.slice(2);
              const o = [...team, ...(retired ? [retired] : [])].find((x) => x.name.toLowerCase() === n);
              onChange({ care: 'custom', customCare: o?.name ?? deal.find((d) => d.toLowerCase() === n) ?? n });
            } else onChange({ care: v as CareType });
          }}
        >
          {std.map((o) => (
            <option key={o.key} value={o.key}>
              {o.name}
            </option>
          ))}
          {(team.length > 0 || retired) && (
            <optgroup label="Added by your team">
              {team.map((o) => (
                <option key={o.key} value={`c:${o.name.toLowerCase()}`}>
                  {o.name}
                </option>
              ))}
              {retired && <option value={`c:${retired.name.toLowerCase()}`}>{retired.name} (retired)</option>}
            </optgroup>
          )}
          {deal.length > 0 && (
            <optgroup label="This deal only">
              {deal.map((n) => (
                <option key={n} value={`c:${n.toLowerCase()}`}>
                  {n}
                </option>
              ))}
            </optgroup>
          )}
          <option value={ADD}>+ Add a custom care setting…</option>
        </select>
      )}
      {pending && (
        <SaveOptionPrompt
          name={pending}
          what="care settings"
          onPermanent={async () => (await savePermanentOption('careSettings', pending)).name}
          onCancel={() => setPending(null)}
          onDone={(n) => {
            setPending(null);
            pickName(n);
          }}
        />
      )}
    </>
  );
}
