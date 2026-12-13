import { getDb } from "@/lib/db/client";
import { getPriceBookSettings, listPriceBookRows } from "@/lib/data/priceBook";
import { PriceBookModule } from "@/components/catalog/PriceBookModule";
import { requirePageUser } from "@/lib/auth/server";
import { getLineup } from "@/lib/data/lineup";
import { allowed } from "@/lib/auth/permissions";
import { costBookState } from "@/lib/data/costBook";
import { getApprovalRoles } from "@/lib/data/thresholds";
import { listUsers } from "@/lib/data/users";
import { lastViewedMarket, listMarkets } from "@/lib/data/markets";

export const dynamic = "force-dynamic";

export default async function CatalogPage() {
  const user = await requirePageUser();
  const db = await getDb();
  const rows = await listPriceBookRows(db);
  // What they can change comes from roles & permissions.
  const canDelete = allowed(user, "pricebook.delete");
  const canLineup = allowed(user, "pricebook.lineup");
  // Deleted items (to look at and restore).
  const archived = canDelete ? await listPriceBookRows(db, { archived: true }) : [];
  const settings = await getPriceBookSettings(db);
  // Core products.
  const lineup = canLineup ? await getLineup(db) : null;
  // The cost book (internal): for people who can see deal margins.
  const costBook = allowed(user, "margin.view") ? await costBookState(db) : null;
  // Approval thresholds: the roles, and the people who can fill them (for editors).
  const canGuardrails = allowed(user, "pricebook.guardrails");
  const approvalRoles = await getApprovalRoles(db);
  const people = canGuardrails ? (await listUsers(db)).filter((u) => u.active).map((u) => ({ id: u.id, name: u.name })) : [];
  const markets = await listMarkets(db);
  // Opens on the market the Deals switcher last showed them.
  const last = await lastViewedMarket(db, user.id);
  const initialMarket = markets.some((m) => m.code === last) ? (last as string) : undefined;
  return <PriceBookModule initialMarket={initialMarket} markets={markets} canMarkets={allowed(user, "markets.manage")} canGuardrails={canGuardrails} approvalRoles={approvalRoles} people={people} rows={rows} canEdit={allowed(user, "pricebook.edit")} canDelete={canDelete} canSettings={canLineup} softwareBilling={settings.softwareBilling} families={settings.families} lineup={lineup} archived={archived} costBook={costBook} canCostEdit={allowed(user, "costbook.edit")} />;
}
