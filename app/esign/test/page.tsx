import { getDb } from '@/lib/db/client';
import { testSigner } from '@/lib/data/esign';
import TestSigning from './TestSigning';

export const dynamic = 'force-dynamic';

/** The test signing stand-in (SIGNUDOC_URL=test): what SignuDoc's signing frame does, without SignuDoc. */
export default async function Page({ searchParams }: { searchParams: { k?: string } }) {
  const k = searchParams.k ?? '';
  try {
    const { r, s } = await testSigner(await getDb(), k);
    return <TestSigning k={k} name={String(s.name)} email={String(s.email)} side={String(s.side)} done={String(s.status) === 'signed' || String(r.status) !== 'sent'} />;
  } catch (e) {
    return <main className="grid min-h-screen place-items-center p-6 text-sm text-neutral-600">{(e as Error).message}</main>;
  }
}
