/**
 * Inputs that save themselves (lib/quote/liveFields): after each draft save, the active version takes the draft's
 * names, wording, timeline and ROI assumptions, so the proposal shows them without a new version.
 *
 * - The active version isn't in front of a prospect yet: it's updated in place, and the edit is logged.
 * - It is (sent, on a share link, or an agreement was requested from it): it stays as it was, and a follow-on version
 *   is saved automatically with the updates (the share link stays where it is until the rep moves it).
 * - Recalculating would move a price or quantity (the price book or pricing rules changed since it was saved): nothing is applied; those
 *   updates wait for the next saved version.
 */
import type { Client } from '@libsql/client';
import { pinDefaults } from './proposalDefaults';
import { createHash } from 'node:crypto';
import { ENGINE_VERSION } from '@/lib/model';
import { normalizeDraft, type QuoteDraft } from '@/lib/quote/draft';
import { applyLive, liveChangeLines } from '@/lib/quote/liveFields';
import { computeOutputs } from '@/lib/quote/outputs';
import type { PriceLine } from '@/lib/pricing/lines';
import { getDraftInputs, getVersionLines, loadPriceBook, writeVersionRows } from './quotes';
import { moneyOf } from '@/lib/money';
import { quoteMarket, quoteMoney } from './markets';

export type LiveSync =
  | { kind: 'updated'; versionId: number; versionNo: number }
  | { kind: 'auto'; versionId: number; versionNo: number; from: number }
  | { kind: 'held'; versionId: number; versionNo: number };

/** A run of one person's edits within this long is one entry in the version's log. */
const EDIT_RUN_MINUTES = 15;

/** Why a saved version can't change any more (it's in front of a prospect), or null. */
export async function versionLock(db: Pick<Client, 'execute'>, versionId: number): Promise<'sent' | 'shared' | 'agreement' | null> {
  const r = await db.execute({
    sql: `SELECT v.status,
            EXISTS (SELECT 1 FROM proposal_exports e WHERE e.quote_version_id = v.id) AS exported,
            EXISTS (SELECT 1 FROM share_links l WHERE l.version_id = v.id AND l.revoked_at IS NULL) AS shared,
            EXISTS (SELECT 1 FROM agreement_requests a WHERE a.version_id = v.id) AS agreement
          FROM quote_versions v WHERE v.id = ?`,
    args: [versionId],
  });
  const x = r.rows[0];
  if (!x) return null;
  if (x.status === 'sent' || Number(x.exported)) return 'sent';
  if (Number(x.shared)) return 'shared';
  if (Number(x.agreement)) return 'agreement';
  return null;
}

/** The prices in a set of lines (what's billed and for how much), ignoring when billing starts and for how long. */
const priceKey = (lines: PriceLine[]) =>
  JSON.stringify(lines.map((l) => [l.communityPosition, l.sku, l.qty, Math.round(l.unitList * 100), Math.round(l.unitNet * 100), l.billing]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))));

/** Bring the active version up to date with the draft's live fields (see the top of this file). */
export async function syncLive(db: Client, quoteId: number, userId: number | null): Promise<LiveSync | null> {
  const q = await db.execute({ sql: 'SELECT active_version_id FROM quotes WHERE id = ?', args: [quoteId] });
  const activeId = q.rows[0]?.active_version_id == null ? null : Number(q.rows[0].active_version_id);
  if (!activeId) return null;
  const vr = await db.execute({ sql: "SELECT id, version_no, inputs_json FROM quote_versions WHERE id = ? AND quote_id = ? AND status <> 'draft'", args: [activeId, quoteId] });
  if (!vr.rows.length) return null;
  const versionNo = Number(vr.rows[0].version_no);
  const current = normalizeDraft(JSON.parse(String(vr.rows[0].inputs_json)) as QuoteDraft);
  const draft = await getDraftInputs(db, quoteId);
  if (!draft) return null;
  const next = applyLive(current, draft);
  if (JSON.stringify(next) === JSON.stringify(current)) return null;

  const { book } = await loadPriceBook(db, await quoteMarket(db, quoteId));
  const { outputs, guardrails, lines } = computeOutputs(next, book, moneyOf(await quoteMoney(db, quoteId)));
  const before = await getVersionLines(db, activeId, []);
  if (priceKey(before) !== priceKey(lines)) return { kind: 'held', versionId: activeId, versionNo };

  const lock = await versionLock(db, activeId);
  const tx = await db.transaction('write');
  try {
    const inputsJson = JSON.stringify(next);
    const hash = createHash('sha256').update(inputsJson).digest('hex');
    if (!lock) {
      await tx.execute({
        sql: `UPDATE quote_versions SET inputs_json = ?, outputs_json = ?, guardrail_json = ?, inputs_hash = ?, engine_version = ?, roi_case = ?, updated_at = datetime('now') WHERE id = ?`,
        args: [inputsJson, JSON.stringify(outputs), JSON.stringify(guardrails), hash, ENGINE_VERSION, next.roiCase, activeId],
      });
      await writeVersionRows(tx, activeId, next, lines);
      // One log entry per person per run of edits: what changed since the run began (none left: it's dropped).
      const last = await tx.execute({
        sql: `SELECT id, before_json FROM version_edits WHERE version_id = ? AND user_id IS ? AND updated_at >= datetime('now', ?) ORDER BY id DESC LIMIT 1`,
        args: [activeId, userId, `-${EDIT_RUN_MINUTES} minutes`],
      });
      if (last.rows.length) {
        const changes = liveChangeLines(normalizeDraft(JSON.parse(String(last.rows[0].before_json)) as QuoteDraft), next);
        if (changes.length) await tx.execute({ sql: "UPDATE version_edits SET changes_json = ?, updated_at = datetime('now') WHERE id = ?", args: [JSON.stringify(changes), Number(last.rows[0].id)] });
        else await tx.execute({ sql: 'DELETE FROM version_edits WHERE id = ?', args: [Number(last.rows[0].id)] });
      } else {
        await tx.execute({
          sql: 'INSERT INTO version_edits (version_id, user_id, before_json, changes_json) VALUES (?, ?, ?, ?)',
          args: [activeId, userId, JSON.stringify(current), JSON.stringify(liveChangeLines(current, next))],
        });
      }
      await tx.commit();
      return { kind: 'updated', versionId: activeId, versionNo };
    }

    // In front of a prospect: a follow-on version takes the updates. It gets the draft's number; the draft moves on one.
    const d = await tx.execute({ sql: "SELECT id, version_no FROM quote_versions WHERE quote_id = ? AND status = 'draft'", args: [quoteId] });
    const draftId = Number(d.rows[0].id);
    const newNo = Number(d.rows[0].version_no);
    await tx.execute({ sql: 'UPDATE quote_versions SET version_no = ? WHERE id = ?', args: [newNo + 1, draftId] });
    const changes = liveChangeLines(current, next);
    const note = `Auto-saved: updates to v${versionNo}, which was ${lock === 'sent' ? 'sent' : lock === 'shared' ? 'shared' : 'used for an agreement request'}`;
    const ins = await tx.execute({
      sql: `INSERT INTO quote_versions (quote_id, version_no, parent_version_id, status, roi_case, inputs_json, engine_version, outputs_json, guardrail_json, inputs_hash,
              change_note, saved_by, saved_at, created_by, changes_json, auto_saved)
            VALUES (?, ?, ?, 'saved', ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, ?, 1) RETURNING id`,
      args: [quoteId, newNo, activeId, next.roiCase, inputsJson, ENGINE_VERSION, JSON.stringify(outputs), JSON.stringify(guardrails), hash, note, userId, userId, JSON.stringify(changes)],
    });
    const newId = Number(ins.rows[0].id);
    await writeVersionRows(tx, newId, next, lines);
    // The proposal's wording and layout carry over, as for any new version.
    await tx.execute({
      sql: `INSERT OR IGNORE INTO proposal_text (quote_version_id, edits_json, layout_json, updated_by, updated_at)
            SELECT ?, edits_json, layout_json, ?, datetime('now') FROM proposal_text WHERE quote_version_id = ?`,
      args: [newId, userId, activeId],
    });
    await pinDefaults(tx, newId, userId);
    await tx.execute({ sql: 'UPDATE quotes SET active_version_id = ? WHERE id = ?', args: [newId, quoteId] });
    await tx.execute({ sql: 'UPDATE quote_versions SET parent_version_id = ? WHERE id = ?', args: [newId, draftId] });
    await tx.commit();
    return { kind: 'auto', versionId: newId, versionNo: newNo, from: versionNo };
  } catch (e) {
    await tx.rollback();
    throw e;
  }
}
