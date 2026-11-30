import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { repFor } from '@/lib/resources/server';
import { allowed, reaches } from '@/lib/auth/permissions';
import { approveScope, dealStage, markProposalSent, withdrawScope } from '@/lib/data/dealStage';
import type { DealAccess } from '@/lib/data/access';
import type { Grantee } from '@/lib/auth/permissions';

const forbidden = (m: string) => Object.assign(new Error(m), { status: 403 });

/** What this person can do from the stepper. */
const capsOf = (u: Grantee, a: DealAccess) => ({
  approveScope: !a.archived && allowed(u, 'deal.approveScope'),
  logSteps: !a.archived && reaches(u, 'deal.logSteps', { isOwner: a.isOwner, collaboratorSwitch: a.isCollaborator }),
});

/** The deal's stage: the stepper, each stage's detail and recent activity, and what this person can do. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId, a, u } = await repFor(params.id);
    return NextResponse.json({ ...(await dealStage(db, dealId)), caps: capsOf(u, a) }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** approveScope { key, note } · withdrawScope · proposalSent { note } */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId, a, u } = await repFor(params.id);
    const caps = capsOf(u, a);
    const b = (await req.json()) as { action?: string; key?: unknown; note?: unknown };
    if (b.action === 'approveScope' || b.action === 'withdrawScope') {
      if (!caps.approveScope) throw forbidden('RevOps approves scope');
      if (b.action === 'approveScope') await approveScope(db, dealId, u.id, { key: b.key, note: b.note });
      else await withdrawScope(db, dealId, u.id);
    } else if (b.action === 'proposalSent') {
      if (!caps.logSteps) throw forbidden('You don’t have permission to log steps done outside the app');
      await markProposalSent(db, dealId, u.id, b.note);
    } else throw Object.assign(new Error('Unknown action'), { status: 400 });
    return NextResponse.json({ ...(await dealStage(db, dealId)), caps });
  } catch (e) {
    return jsonError(e);
  }
}
