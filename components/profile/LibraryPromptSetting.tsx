'use client';

/** Profile: whether adding a file, video or link to a deal room asks "Save it to the Content Library too?". */
import { useState } from 'react';

export function LibraryPromptSetting({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  const set = async (v: boolean) => {
    setOn(v);
    setErr(null);
    const r = await fetch('/api/library/prompt', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ on: v }) });
    if (!r.ok) (setOn(!v), setErr('Couldn’t save. Try again.'));
  };
  return (
    <section className="rounded-2xl border border-[#E7E2D9] bg-white p-5">
      <h2 className="text-[15px] font-semibold">Content library prompts</h2>
      <div className="mt-2 flex items-center gap-4">
        <p className="flex-1 text-[13px] text-teton-ui-gray">After you add a file, video or link to a deal room, ask whether to save it to the Content library too.</p>
        <button type="button" role="switch" aria-checked={on} aria-label="Ask to save to the Content library" onClick={() => void set(!on)} className={`relative w-[42px] h-6 flex-shrink-0 rounded-full transition-colors duration-200 motion-reduce:transition-none ${on ? 'bg-[#3F8CEA]' : 'bg-[#D5D9DE]'}`}>
          <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 motion-reduce:transition-none ${on ? 'translate-x-[18px]' : ''}`} />
        </button>
      </div>
      {err && <p role="alert" className="mt-1 text-[12.5px] text-[#B4442C]">{err}</p>}
    </section>
  );
}
