'use client';

/**
 * Templates → Emails: every email to prospects (proposal and agreement). Pick one to see when it goes and to whom,
 * edit its wording (subject, heading, opening line, button, the box under the button, footer) with {placeholders},
 * and see it live with sample data, desktop or phone. Parts built from the deal are listed as automatic. Each email
 * has an on/off switch for every deal (the sign-in code is always on). Admins edit; everyone else reads.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { Collapse } from '@/components/form/fields';
import type { EmailDef, EmailField, EmailSetting, EmailText } from '@/lib/email/registry';

const LABEL: Record<EmailField, string> = { subject: 'Subject', eyebrow: 'Label above the heading', heading: 'Heading', intro: 'Opening line', card: 'Card title', button: 'Button', after: 'Box under the button', footer: 'Footer' };
const LONG: EmailField[] = ['intro', 'after', 'footer'];
const ago = (s: string) => {
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

export function EmailTemplates() {
  const [emails, setEmails] = useState<EmailDef[] | null>(null);
  const [settings, setSettings] = useState<Record<string, EmailSetting>>({});
  const [canEdit, setCanEdit] = useState(false);
  const [sel, setSel] = useState('ag_sent');
  const [draft, setDraft] = useState<EmailText>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop');
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const lastField = useRef<{ f: EmailField; el: HTMLInputElement | HTMLTextAreaElement } | null>(null);

  useEffect(() => {
    fetch('/api/email-templates', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j: { emails: EmailDef[]; settings: Record<string, EmailSetting>; canEdit: boolean }) => {
        setEmails(j.emails);
        setSettings(j.settings);
        setCanEdit(j.canEdit);
      })
      .catch(() => setMsg({ ok: false, text: 'Couldn’t load the emails' }));
  }, []);
  const def = emails?.find((e) => e.key === sel) ?? null;
  const saved = settings[sel];
  // What the fields show: the draft, else the saved wording, else the default.
  const valueOf = (f: EmailField) => (f in draft ? (draft[f] ?? '') : (saved?.text[f] ?? def?.defaults[f] ?? ''));
  const current = useMemo<EmailText>(() => {
    if (!def) return {};
    const out: EmailText = {};
    for (const f of Object.keys(def.defaults) as EmailField[]) out[f] = f in draft ? draft[f] : saved?.text[f] ?? def.defaults[f];
    return out;
  }, [def, draft, saved]);

  // The preview follows the wording, a moment after typing stops.
  useEffect(() => {
    if (!def) return;
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/email-templates/${def.key}/preview`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: current }), signal: ctl.signal });
        if (r.ok) setPreview(await r.json());
      } catch {
        /* aborted */
      }
    }, preview ? 300 : 0);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [def, current]);

  const pick = (key: string) => {
    if (key === sel) return;
    if (dirty && !window.confirm('Leave without saving your changes to this email?')) return;
    setSel(key);
    setDraft({});
    setDirty(false);
    setMsg(null);
  };
  const edit = (f: EmailField, v: string) => {
    setDraft((d) => ({ ...d, [f]: v }));
    setDirty(true);
  };
  const insertVar = (name: string) => {
    const at = lastField.current;
    const token = `{${name}}`;
    if (!at) return;
    const { f, el } = at;
    const v = valueOf(f);
    const s = el.selectionStart ?? v.length;
    const e = el.selectionEnd ?? v.length;
    edit(f, v.slice(0, s) + token + v.slice(e));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + token.length, s + token.length);
    });
  };
  const put = async (body: { enabled?: boolean; text?: EmailText }, key = sel) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch(`/api/email-templates/${key}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'Couldn’t save');
      setSettings((s) => ({ ...s, [key]: j as EmailSetting }));
      return true;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    if (await put({ text: current })) {
      setDraft({});
      setDirty(false);
      setMsg({ ok: true, text: 'Saved. Emails from now on use this wording.' });
    }
  };
  const test = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch(`/api/email-templates/${sel}/test`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: current }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'Couldn’t send the test');
      setMsg({ ok: true, text: `Test sent to ${j.to}.` });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  const reset = () => {
    if (!def) return;
    setDraft({ ...def.defaults });
    setDirty(true);
    setMsg({ ok: true, text: 'Back to the default wording: save to keep it.' });
  };

  if (!emails) return <p className="text-sm text-teton-ui-gray">{msg?.text ?? 'Loading…'}</p>;
  const groups: Array<['proposal' | 'agreement' | 'team', string]> = [['proposal', 'Proposal'], ['agreement', 'Agreement'], ['team', 'Team']];
  const edited = (k: string) => Object.keys(settings[k]?.text ?? {}).length > 0;

  return (
    <div className="rounded-2xl border border-teton-off-white bg-white overflow-hidden">
      <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-[250px_minmax(0,1fr)] xl:grid-cols-[250px_minmax(0,1fr)_minmax(0,1fr)]">
        {/* List */}
        <aside className="border-b md:border-b-0 md:border-r border-[#E7E2D9] bg-[#FBF9F5] p-3">
          <label className="md:hidden block text-[12px] font-semibold text-teton-dark-gray">Email
            <select value={sel} onChange={(e) => pick(e.target.value)} className="input-field mt-1">
              {emails.map((e) => <option key={e.key} value={e.key}>{e.group === 'proposal' ? 'Proposal' : e.group === 'team' ? 'Team' : 'Agreement'} · {e.name}{settings[e.key]?.enabled ? '' : ' (off)'}</option>)}
            </select>
          </label>
          <div className="max-md:hidden">
            {groups.map(([g, label]) => (
              <div key={g}>
                <p className="mt-2 mb-1.5 px-1 text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">{label}</p>
                {emails.filter((e) => e.group === g).map((e) => {
                  const on = !!settings[e.key]?.enabled;
                  return (
                    <div key={e.key} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 mb-0.5 transition-colors ${sel === e.key ? 'bg-white shadow-[0_0_0_1px_#E7E2D9]' : 'hover:bg-white/60'}`}>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={on}
                        aria-label={`${e.name}: ${on ? 'on' : 'off'}`}
                        disabled={!canEdit || !e.canDisable || busy}
                        title={!e.canDisable ? 'Always on: people need it to sign in' : on ? 'On for every deal' : 'Off: not sent'}
                        onClick={() => void put({ enabled: !on }, e.key)}
                        className={`relative inline-block w-8 h-[18px] shrink-0 rounded-full transition-colors duration-200 motion-reduce:transition-none disabled:opacity-60 ${on ? 'bg-teton-ink' : 'bg-[#D5CFC5]'}`}
                      >
                        <span className={`absolute top-[2px] left-[2px] w-[14px] h-[14px] rounded-full bg-white shadow transition-transform duration-200 motion-reduce:transition-none ${on ? 'translate-x-[14px]' : ''}`} />
                      </button>
                      <button type="button" onClick={() => pick(e.key)} className={`flex-1 min-w-0 text-left text-[12.5px] min-h-[30px] truncate ${sel === e.key ? 'font-semibold' : ''} ${on ? '' : 'text-teton-ui-gray'}`}>{e.name}</button>
                      {!e.canDisable ? <span className="text-[9.5px] font-bold text-teton-ui-gray">LOCKED</span> : edited(e.key) ? <span className="text-[9.5px] font-bold text-[#8A5A00]">EDITED</span> : null}
                    </div>
                  );
                })}
              </div>
            ))}
            <p className="mt-3 px-1 text-[11px] text-teton-ui-gray">A switch turns an email on or off for every deal. Agreement emails start off.</p>
          </div>
        </aside>
        {/* Form */}
        {def && (
          <section className="p-4 sm:p-5 xl:border-r border-[#E7E2D9] min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[17px] font-semibold">{def.name}</h2>
              {edited(def.key) && <span className="rounded-md bg-[#FFF3D6] px-1.5 py-px text-[11px] font-bold text-[#8A5A00]">Edited</span>}
              <span className={`rounded-md px-1.5 py-px text-[11px] font-bold ${saved?.enabled ? 'bg-[#E3F4E8] text-[#1F6B3A]' : 'bg-[#F1EEE8] text-teton-ui-gray'}`}>{saved?.enabled ? 'On' : 'Off'}</span>
            </div>
            <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[12px]">
              <dt className="text-teton-ui-gray">Sent when</dt><dd>{def.when}</dd>
              <dt className="text-teton-ui-gray">To</dt><dd>{def.who}</dd>
              <dt className="text-teton-ui-gray">From</dt><dd>{def.from}</dd>
              {saved?.updatedBy && <><dt className="text-teton-ui-gray">Last edited</dt><dd>{saved.updatedBy} · {ago(saved.updatedAt ?? '')}</dd></>}
            </dl>
            {!canEdit && <p className="mt-3 rounded-lg bg-[#EEF5FE] px-3 py-2 text-[12px] text-[#1F4F96]">Only admins can change emails.</p>}
            {(Object.keys(def.defaults) as EmailField[]).map((f) => (
              <label key={f} className="mt-3 block text-[11.5px] font-semibold text-teton-dark-gray">
                {LABEL[f]}
                {f === 'after' && <span className="font-normal text-teton-ui-gray"> (the grey box)</span>}
                {LONG.includes(f) ? (
                  <textarea value={valueOf(f)} disabled={!canEdit} rows={f === 'footer' ? 2 : 3} onFocus={(e) => (lastField.current = { f, el: e.currentTarget })} onChange={(e) => edit(f, e.target.value)} placeholder={def.defaults[f] ? '' : 'Automatic: fits what’s in the email'} className="input-field mt-1 font-normal text-[13px] resize-y disabled:bg-[#FBFAF7]" />
                ) : (
                  <input value={valueOf(f)} disabled={!canEdit} onFocus={(e) => (lastField.current = { f, el: e.currentTarget })} onChange={(e) => edit(f, e.target.value)} placeholder={def.defaults[f] ? '' : 'Automatic: fits what’s in the email'} className="input-field mt-1 font-normal text-[13px] disabled:bg-[#FBFAF7]" />
                )}
              </label>
            ))}
            {canEdit && (
              <div className="mt-2">
                <p className="text-[11px] text-teton-ui-gray">Click a placeholder to add it where your cursor is:</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {def.vars.map((v) => (
                    <button key={v} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertVar(v)} className="rounded-md border border-dashed border-[#CFE0F7] bg-white px-2 min-h-[28px] text-[11.5px] font-semibold text-[#1F5FB5] hover:bg-[#EEF5FE]">{`{${v}}`}</button>
                  ))}
                </div>
              </div>
            )}
            {def.auto.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {def.auto.map((a) => (
                  <p key={a} className="rounded-lg border border-dashed border-[#D5CFC5] bg-[#FBFAF7] px-3 py-2 text-[12px] text-teton-ui-gray">🔒 <b className="font-semibold text-teton-dark-gray">Automatic:</b> {a}</p>
                ))}
              </div>
            )}
            {canEdit && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button type="button" className="btn-primary" disabled={busy || !dirty} onClick={() => void save()}>Save</button>
                <button type="button" className="btn-secondary" disabled={busy} onClick={() => void test()}>✉ Send me a test</button>
                <span className="flex-1" />
                <button type="button" className="btn-ghost text-sm" disabled={busy} onClick={reset}>↺ Back to the default wording</button>
              </div>
            )}
            <Collapse open={!!msg}>
              <p role={msg?.ok ? 'status' : 'alert'} className={`mt-3 rounded-lg px-3 py-2 text-[12.5px] ${msg?.ok ? 'bg-[#E3F4E8] text-[#1F6B3A]' : 'bg-[#FDF0EE] text-[#B4442C]'}`}>{msg?.text}</p>
            </Collapse>
          </section>
        )}
        {/* Preview */}
        <section className="p-4 sm:p-5 bg-[#FCFBF9] border-t xl:border-t-0 border-[#E7E2D9] md:col-span-2 xl:col-span-1 min-w-0">
          <div className="flex items-center gap-2 mb-2.5">
            <p className="text-[14px] font-bold">Preview</p>
            <span className="text-[11.5px] text-teton-ui-gray">sample deal: ABC Senior Living</span>
            <SegGroup className="ml-auto inline-flex rounded-[9px] bg-[#ECE9E3] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[7px]" label="Preview width">
              {(['desktop', 'phone'] as const).map((d) => (
                <button key={d} type="button" role="radio" aria-checked={device === d} onClick={() => setDevice(d)} className={`px-3 min-h-[30px] rounded-[7px] text-[12px] font-semibold transition-colors duration-200 ${device === d ? 'text-teton-ink' : 'text-teton-ui-gray'}`}>{d === 'desktop' ? 'Desktop' : 'Phone'}</button>
              ))}
            </SegGroup>
          </div>
          <Frame html={preview?.html ?? ''} subject={preview?.subject ?? ''} device={device} />
        </section>
      </div>
    </div>
  );
}

function Frame({ html, subject, device }: { html: string; subject: string; device: 'desktop' | 'phone' }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(560);
  const [height, setHeight] = useState(900);
  const width = device === 'phone' ? 375 : 660;
  const scale = Math.min(1, (boxW - (device === 'phone' ? 24 : 0)) / width);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth));
    ro.observe(el);
    setBoxW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const doc = frame.current?.contentDocument;
    if (!doc || !html) return;
    doc.open();
    doc.write(html.replace('</head>', '<style>html,body{overflow:hidden}</style></head>'));
    doc.close();
    const measure = () => setHeight(doc.documentElement.scrollHeight);
    measure();
    doc.querySelectorAll('img').forEach((im) => im.addEventListener('load', measure));
  }, [html, width]);
  return (
    <div className="rounded-xl border border-[#E3DFD8] bg-white shadow-[0_6px_18px_rgba(0,0,0,.05)] overflow-hidden">
      <div className="px-4 py-3 border-b border-[#EFECE6]"><p className="text-[13.5px] font-bold leading-snug break-words">{subject || '…'}</p></div>
      <div ref={box} className="bg-[#F4F1EC] overflow-hidden transition-[height] duration-200 motion-reduce:transition-none" style={{ height: height * scale }}>
        <div className={device === 'phone' ? 'mx-auto' : ''} style={{ width: width * scale }}>
          <iframe ref={frame} title="Email preview" className="block border-0 origin-top-left" style={{ width, height, transform: `scale(${scale})` }} sandbox="allow-same-origin" />
        </div>
      </div>
    </div>
  );
}
