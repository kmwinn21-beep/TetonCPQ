'use client';

/**
 * One proposal page on its own: printed (the browser's print / save as PDF), or as a PDF file made on the server.
 * The other pages stay off the paper (print CSS keyed on html[data-print-page] and the page's [data-print-only]).
 */

/** Print (or save as PDF from the print dialog) just this page. */
export function printPage(id: string): void {
  const el = Array.from(document.querySelectorAll<HTMLElement>('[data-bc-page]')).find((x) => x.dataset.bcPage === id);
  if (!el) return;
  const html = document.documentElement;
  const done = () => {
    delete html.dataset.printPage;
    el.removeAttribute('data-print-only');
    window.removeEventListener('afterprint', done);
  };
  html.dataset.printPage = id;
  el.setAttribute('data-print-only', '');
  window.addEventListener('afterprint', done);
  window.print();
  // Browsers that don't fire afterprint (print() returns once the dialog closes).
  setTimeout(done, 1000);
}

/** Download (or share, on phones) a PDF file of just this page. */
export async function downloadPagePdf(versionId: number, id: string, fallbackName: string, doc: string | null = null): Promise<void> {
  const res = await fetch(`/api/proposals/${versionId}/pdf?page=${encodeURIComponent(id)}${doc ? `&doc=${encodeURIComponent(doc)}` : ''}`, { cache: 'no-store' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Couldn’t make the PDF');
  const blob = await res.blob();
  const m = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get('content-disposition') ?? '');
  const name = m ? decodeURIComponent(m[1]) : fallbackName;
  const file = new File([blob], name, { type: 'application/pdf' });
  if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
