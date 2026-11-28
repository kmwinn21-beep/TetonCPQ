'use client';

/** Admin: the documents a new deal's agreement starts with (MSA and Order Form unless changed). */
import { useState } from 'react';
import type { DefaultDoc } from '@/lib/data/agreementDocs';

const KINDS: Array<[string, string]> = [['msa', 'MSA'], ['order_form', 'Order Form'], ['baa', 'BAA'], ['pilot_addendum', 'Pilot addendum'], ['sow', 'SOW'], ['other', 'Other']];

export function AgreementDefaults({ initial }: { initial: DefaultDoc[] }) {
  const [docs, setDocs] = useState(initial);
  const [saved, setSaved] = useState(JSON.stringify(initial));
  const [msg, setMsg] = useState<string | null>(null);
  const dirty = JSON.stringify(docs) !== saved;
  const save = async () => {
    setMsg(null);
    const r = await fetch('/api/agreement-defaults', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ docs }) });
    const j = await r.json();
    if (!r.ok) return setMsg(j.error ?? 'Couldn’t save');
    setDocs(j.docs);
    setSaved(JSON.stringify(j.docs));
    setMsg('Saved. New agreements start with these.');
  };
  return (
    <section className="max-w-[90rem] mx-auto mt-8 mb-24 rounded-xl border border-[#E7E2D9] bg-white p-4">
      <h2 className="text-[16px] font-semibold">Agreement: default documents</h2>
      <p className="text-[12.5px] text-teton-ui-gray">The documents a new deal’s agreement starts with. Deals already started keep theirs.</p>
      <ul className="mt-3 space-y-2">
        {docs.map((d, i) => (
          <li key={i} className="flex flex-wrap items-center gap-2">
            <select aria-label="Type" className="input-field w-auto py-1.5 text-[13px]" value={d.kind} onChange={(e) => setDocs(docs.map((x, j) => (j === i ? { ...x, kind: e.target.value } : x)))}>
              {KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <input aria-label="Name" className="input-field flex-1 min-w-[12rem] py-1.5 text-[13px]" value={d.name} maxLength={80} onChange={(e) => setDocs(docs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <button type="button" className="btn-ghost text-sm min-h-[36px]" disabled={docs.length <= 1} onClick={() => setDocs(docs.filter((_, j) => j !== i))}>Remove</button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="btn-secondary text-sm" disabled={docs.length >= 8} onClick={() => setDocs([...docs, { kind: 'other', name: '' }])}>+ Document</button>
        <button type="button" className="btn-primary text-sm" disabled={!dirty || docs.some((d) => !d.name.trim())} onClick={() => void save()}>Save</button>
        {msg && <span className="text-[12.5px] text-teton-ui-gray">{msg}</span>}
      </div>
    </section>
  );
}
