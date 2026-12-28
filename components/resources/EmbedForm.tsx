'use client';

/**
 * "Embed a deck, video or page" in the deal room's + Add menu: a link from a site we know (Canva, Google Slides, Pitch,
 * YouTube, Vimeo, Loom, Wistia), or any site's embed code (<iframe …>). It says what it found and previews it before
 * adding, and can offer to save it to the library.
 */
import { useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { Collapse } from '@/components/form/fields';
import { EMBED_CODE_MAX, embedFromInput, isDeckEmbed, isEmbedCode, resolveEmbed, type Embed } from '@/lib/resources/embed';

const NAMES: Record<Embed['provider'], string> = { canva: 'Canva', gslides: 'Google Slides', pitch: 'Pitch', youtube: 'YouTube', vimeo: 'Vimeo', loom: 'Loom', wistia: 'Wistia', web: 'Embed' };

/** What the pasted text gives: an embed, a reason it can't be one, or nothing yet. */
function check(how: 'url' | 'code', v: string): { e: Embed } | { err: string } | null {
  const t = v.trim();
  if (!t) return null;
  if (how === 'url') {
    if (isEmbedCode(t)) return { err: 'That’s embed code. Switch to Embed code to use it.' };
    const e = resolveEmbed(t);
    return e ? { e } : { err: 'We can’t show that link on the page. Paste the site’s embed code instead, or add it as a link.' };
  }
  if (t.length > EMBED_CODE_MAX) return { err: `That’s longer than ${EMBED_CODE_MAX.toLocaleString('en-US')} characters.` };
  if (!isEmbedCode(t)) return { err: 'Paste the whole code, starting with <iframe.' };
  const e = embedFromInput(t);
  return e ? { e } : { err: 'Its address needs to be a public https:// address.' };
}

export function EmbedForm({ onAdd, onBack, libraryDefault }: { onAdd: (b: Record<string, unknown>) => Promise<boolean>; onBack: () => void; /** null: they can't add to the library. */ libraryDefault: boolean | null }) {
  const [how, setHow] = useState<'url' | 'code'>('url');
  const [url, setUrl] = useState('');
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [save, setSave] = useState(libraryDefault ?? false);
  const [busy, setBusy] = useState(false);
  const raw = how === 'url' ? url : code;
  const res = check(how, raw);
  const e = res && 'e' in res ? res.e : null;
  const field = 'w-full h-9 rounded-[9px] border border-[#D5D9DE] px-2.5 text-[12.5px] outline-none focus:border-[#3F8CEA]';
  return (
    <form
      className="p-2 space-y-2"
      onSubmit={async (ev) => {
        ev.preventDefault();
        if (!e || busy) return;
        setBusy(true);
        // On success the menu closes (and this form with it).
        if (!(await onAdd({ kind: 'embed', url: raw.trim(), title, ...(libraryDefault != null ? { saveToLibrary: save } : {}) }))) setBusy(false);
      }}
    >
      <b className="block text-[12.5px]">Embed a deck, video or page</b>
      <SegGroup className="relative flex w-full rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="Link or embed code">
        {(['url', 'code'] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={how === m} onClick={() => setHow(m)} className={`relative z-[1] flex-1 h-8 px-3 rounded-[8px] text-[12.5px] font-semibold transition-colors duration-200 motion-reduce:transition-none ${how === m ? 'text-teton-ink' : 'text-[#6B7380]'}`}>
            {m === 'url' ? 'Link' : 'Embed code'}
          </button>
        ))}
      </SegGroup>
      <Collapse open={how === 'url'}>
        <input className={field} value={url} onChange={(ev) => setUrl(ev.target.value)} placeholder="https://www.canva.com/design/… or a YouTube / Loom link" aria-label="Link" autoFocus />
        <p className="mt-1.5 text-[11px] leading-snug text-teton-ui-gray">Canva, Google Slides and Pitch decks, and YouTube, Vimeo, Loom and Wistia videos. For Canva, the design has to be shared with “Anyone with the link”.</p>
      </Collapse>
      <Collapse open={how === 'code'}>
        <textarea
          className="w-full min-h-[96px] rounded-[9px] border border-[#D5D9DE] px-2.5 py-2 text-[12px] leading-snug font-mono outline-none focus:border-[#3F8CEA] resize-y"
          value={code}
          maxLength={EMBED_CODE_MAX}
          onChange={(ev) => setCode(ev.target.value)}
          placeholder={'<iframe src="https://example.com/embed" width="600" height="400" allowfullscreen></iframe>'}
          aria-label="Embed code"
          spellCheck={false}
        />
        <p className="mt-1 flex gap-2 text-[11px] leading-snug text-teton-ui-gray">
          <span className="flex-1">From any site’s Embed or “Share to website” option. Only its address is kept.</span>
          <span className="tabular-nums">
            {code.length.toLocaleString('en-US')}/{EMBED_CODE_MAX.toLocaleString('en-US')}
          </span>
        </p>
      </Collapse>
      <div aria-live="polite" className="min-h-[18px] text-[11.5px] leading-snug">
        {res && 'err' in res && <span className="font-semibold text-[#B4442C]">{res.err}</span>}
        {e && (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-[#E6F6EC] px-2 py-0.5 font-semibold text-[#1E7A46]">Ready to embed</span>
            <span className="text-[#5A6270]">{e.provider === 'web' ? e.host : NAMES[e.provider]} · {isDeckEmbed(e) ? 'deck' : e.provider === 'web' ? 'page' : 'video'}</span>
          </span>
        )}
      </div>
      <Collapse open={!!e}>
        <div className="relative w-full aspect-video rounded-[10px] overflow-hidden border border-[#E8E4DC] bg-[#EDEAE4]">
          {e &&
            (e.provider === 'web' ? (
              <iframe key={e.src} title="Preview" src={e.src} className="absolute inset-0 w-full h-full" sandbox="allow-scripts allow-same-origin allow-forms allow-presentation" referrerPolicy="strict-origin-when-cross-origin" loading="lazy" />
            ) : (
              <iframe key={e.src} title="Preview" src={e.src} className="absolute inset-0 w-full h-full" allow="fullscreen; encrypted-media" loading="lazy" />
            ))}
        </div>
        <p className="mt-1 text-[11px] text-teton-ui-gray">Preview. If it stays blank, the site doesn’t allow embedding; add it as a link instead.</p>
      </Collapse>
      <input className={field} value={title} onChange={(ev) => setTitle(ev.target.value)} placeholder="Title (optional)" aria-label="Title" />
      {libraryDefault != null && (
        <button type="button" role="switch" aria-checked={save} onClick={() => setSave(!save)} className="w-full flex items-center gap-2.5 rounded-[10px] border border-[#E8E4DC] px-2.5 py-2 text-left min-h-[44px]">
          <span className="min-w-0 flex-1">
            <b className="block text-[12.5px]">Save to library</b>
            <small className="block text-[11px] leading-snug text-teton-ui-gray">So you and your team can reuse it in other rooms</small>
          </span>
          <span className={`relative w-[34px] h-5 flex-shrink-0 rounded-full transition-colors duration-200 motion-reduce:transition-none ${save ? 'bg-[#3F8CEA]' : 'bg-[#D5D9DE]'}`}>
            <span className={`absolute left-0 top-[3px] h-[14px] w-[14px] rounded-full bg-white transition-transform duration-200 motion-reduce:transition-none ${save ? 'translate-x-[17px]' : 'translate-x-[3px]'}`} />
          </span>
        </button>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className="h-8 px-3 rounded-lg border border-[#D5D9DE] text-[12.5px] font-semibold" onClick={onBack}>
          Back
        </button>
        <button type="submit" className="h-8 px-3 rounded-lg bg-teton-ink text-white text-[12.5px] font-semibold disabled:opacity-50" disabled={!e || busy}>
          {busy ? 'Adding…' : 'Add'}
        </button>
      </div>
    </form>
  );
}
