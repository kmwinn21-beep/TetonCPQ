/**
 * Schema migrations, applied in order, each exactly once (tracked in
 * _migrations). Append new ones; never edit one that has shipped.
 *
 * Money is stored in dollars (REAL) to match the engine; quote versions store
 * the full inputs and outputs as JSON so a sent quote never changes.
 */
import { MARKETS } from '@/lib/pricing/markets';

export const MIGRATIONS: Array<{ id: number; name: string; sql: string[] }> = [
  {
    id: 1,
    name: 'initial schema',
    sql: [
      `CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'rep' CHECK (role IN ('rep','deal_desk','vp_sales','ceo','admin')),
        password_hash TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE deals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_name TEXT NOT NULL,
        owner_id INTEGER REFERENCES users(id),
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','won','lost','archived')),
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE quotes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        name TEXT NOT NULL DEFAULT 'Proposal',
        presentation TEXT NOT NULL DEFAULT 'opex' CHECK (presentation IN ('opex','capex','both')),
        created_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE quote_versions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        quote_id INTEGER NOT NULL REFERENCES quotes(id),
        version_no INTEGER NOT NULL,
        parent_version_id INTEGER REFERENCES quote_versions(id),
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','saved','sent','superseded')),
        roi_case TEXT,
        engine_version TEXT,
        inputs_json TEXT NOT NULL,
        outputs_json TEXT,
        guardrail_json TEXT,
        inputs_hash TEXT,
        change_note TEXT,
        created_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        saved_at TEXT,
        sent_at TEXT,
        sent_to TEXT,
        UNIQUE (quote_id, version_no)
      )`,
      // A saved version is frozen: its inputs, outputs and number can never change, and it can't be deleted.
      // Only status / sent fields may move (e.g. saved → sent).
      `CREATE TRIGGER quote_versions_frozen_update
        BEFORE UPDATE ON quote_versions
        WHEN OLD.status <> 'draft' AND (
          NEW.inputs_json IS NOT OLD.inputs_json OR NEW.outputs_json IS NOT OLD.outputs_json OR
          NEW.guardrail_json IS NOT OLD.guardrail_json OR NEW.engine_version IS NOT OLD.engine_version OR
          NEW.version_no IS NOT OLD.version_no OR NEW.quote_id IS NOT OLD.quote_id OR NEW.status = 'draft')
        BEGIN SELECT RAISE(ABORT, 'quote version is frozen'); END`,
      `CREATE TRIGGER quote_versions_frozen_delete
        BEFORE DELETE ON quote_versions
        WHEN OLD.status <> 'draft'
        BEGIN SELECT RAISE(ABORT, 'quote version is frozen'); END`,
      `CREATE UNIQUE INDEX one_draft_per_quote ON quote_versions(quote_id) WHERE status = 'draft'`,
      // Communities as quoted in a saved version (the draft keeps them in inputs_json).
      `CREATE TABLE communities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        quote_version_id INTEGER NOT NULL REFERENCES quote_versions(id),
        position INTEGER NOT NULL,
        name TEXT NOT NULL,
        market TEXT,
        beds INTEGER NOT NULL,
        snf_beds INTEGER NOT NULL DEFAULT 0,
        coverage TEXT NOT NULL CHECK (coverage IN ('rooms_only','full_facility')),
        ecall INTEGER NOT NULL DEFAULT 0,
        is_pilot INTEGER NOT NULL DEFAULT 0,
        pilot_units INTEGER,
        occupancy REAL,
        go_live_month TEXT,
        roi_delay_months INTEGER,
        additional_sensors INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE TABLE quote_version_lines (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        quote_version_id INTEGER NOT NULL REFERENCES quote_versions(id),
        community_position INTEGER,
        sku TEXT NOT NULL,
        description TEXT,
        qty REAL NOT NULL,
        unit_list REAL NOT NULL,
        unit_net REAL NOT NULL,
        billing TEXT NOT NULL CHECK (billing IN ('monthly','one_time')),
        start_month INTEGER,
        term_months INTEGER,
        concession_code TEXT
      )`,
      `CREATE TABLE products (
        sku TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        pricing_model TEXT NOT NULL CHECK (pricing_model IN ('per_bed_month','per_bed_once','per_unit_once','per_unit_month','multiplier')),
        list_price REAL NOT NULL,
        description TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE assumptions (
        key TEXT NOT NULL,
        roi_case TEXT,
        value REAL NOT NULL,
        label TEXT,
        unit TEXT,
        effective_from TEXT NOT NULL DEFAULT (date('now')),
        updated_by INTEGER REFERENCES users(id),
        PRIMARY KEY (key, roi_case, effective_from)
      )`,
      `CREATE TABLE approval_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        quote_version_id INTEGER NOT NULL REFERENCES quote_versions(id),
        rule_code TEXT NOT NULL,
        required_role TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','rejected','withdrawn')),
        requested_by INTEGER REFERENCES users(id),
        requested_at TEXT NOT NULL DEFAULT (datetime('now')),
        decided_by INTEGER REFERENCES users(id),
        decided_at TEXT,
        note TEXT,
        evidence_url TEXT
      )`,
      `CREATE TABLE proposal_exports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        quote_version_id INTEGER NOT NULL REFERENCES quote_versions(id),
        html_snapshot TEXT NOT NULL,
        template_version TEXT NOT NULL,
        created_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_quotes_deal ON quotes(deal_id)`,
      `CREATE INDEX idx_versions_quote ON quote_versions(quote_id, version_no)`,
      `CREATE INDEX idx_communities_version ON communities(quote_version_id)`,
    ],
  },
  {
    id: 2,
    name: 'who saved and sent each version',
    sql: [
      `ALTER TABLE quote_versions ADD COLUMN saved_by INTEGER REFERENCES users(id)`,
      `ALTER TABLE quote_versions ADD COLUMN sent_by INTEGER REFERENCES users(id)`,
      `CREATE INDEX idx_deals_owner ON deals(owner_id)`,
    ],
  },
  {
    id: 3,
    name: 'beds by care type',
    sql: [
      `ALTER TABLE communities ADD COLUMN il_beds INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE communities ADD COLUMN al_beds INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE communities ADD COLUMN mc_beds INTEGER NOT NULL DEFAULT 0`,
      // Rows saved before the split: their single count was AL.
      `UPDATE communities SET al_beds = beds WHERE il_beds = 0 AND al_beds = 0 AND mc_beds = 0`,
    ],
  },
  {
    id: 4,
    name: 'proposal wording edits per version',
    sql: [
      `CREATE TABLE proposal_text (
        quote_version_id INTEGER PRIMARY KEY REFERENCES quote_versions(id),
        edits_json TEXT NOT NULL DEFAULT '{}',
        updated_by INTEGER REFERENCES users(id),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
    ],
  },
  {
    id: 5,
    name: 'proposal layout per version',
    sql: [`ALTER TABLE proposal_text ADD COLUMN layout_json TEXT`],
  },
  {
    id: 6,
    name: 'who last changed a list price',
    sql: [`ALTER TABLE products ADD COLUMN updated_by INTEGER REFERENCES users(id)`],
  },
  {
    id: 7,
    name: 'version change lists and the active version',
    sql: [
      // What changed from the version it was based on, as readable lines.
      `ALTER TABLE quote_versions ADD COLUMN changes_json TEXT`,
      // The version the draft was last made from (saved, or made active).
      `ALTER TABLE quotes ADD COLUMN active_version_id INTEGER REFERENCES quote_versions(id)`,
    ],
  },
  {
    id: 8,
    name: 'deleting versions, and floor plans per community',
    sql: [
      // Saved versions stay unchangeable, but a rep can now delete one outright (the app removes its rows too).
      `DROP TRIGGER IF EXISTS quote_versions_frozen_delete`,
      // Floor plans uploaded for a deal's community (by the community's id in the draft), stored in chunks.
      `CREATE TABLE floor_plans (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        quote_id INTEGER NOT NULL REFERENCES quotes(id),
        community_id TEXT NOT NULL,
        name TEXT NOT NULL,
        mime TEXT NOT NULL,
        size INTEGER NOT NULL,
        chunks INTEGER NOT NULL DEFAULT 0,
        complete INTEGER NOT NULL DEFAULT 0,
        uploaded_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_floor_plans_quote ON floor_plans(quote_id, community_id)`,
      `CREATE TABLE floor_plan_chunks (
        floor_plan_id INTEGER NOT NULL REFERENCES floor_plans(id),
        idx INTEGER NOT NULL,
        data BLOB NOT NULL,
        PRIMARY KEY (floor_plan_id, idx)
      )`,
    ],
  },
  {
    id: 9,
    name: 'floor plan notes, comments and read marks',
    sql: [
      // A note tagged at a spot on a floor plan page, with a box placed on the page (positions are 0–1 of the page).
      `CREATE TABLE plan_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        quote_id INTEGER NOT NULL REFERENCES quotes(id),
        floor_plan_id INTEGER NOT NULL REFERENCES floor_plans(id),
        number INTEGER NOT NULL,
        page INTEGER NOT NULL DEFAULT 1,
        x REAL NOT NULL,
        y REAL NOT NULL,
        box_x REAL NOT NULL,
        box_y REAL NOT NULL,
        box_w REAL NOT NULL,
        box_h REAL NOT NULL,
        body TEXT NOT NULL,
        room_type_id TEXT,
        color TEXT NOT NULL,
        on_plan INTEGER NOT NULL DEFAULT 1,
        author_id INTEGER NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_plan_notes_plan ON plan_notes(floor_plan_id)`,
      // Comments on a note, or general comments on the plan (note_id null).
      `CREATE TABLE plan_comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        quote_id INTEGER NOT NULL REFERENCES quotes(id),
        floor_plan_id INTEGER NOT NULL REFERENCES floor_plans(id),
        note_id INTEGER REFERENCES plan_notes(id),
        body TEXT NOT NULL,
        author_id INTEGER NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_plan_comments_plan ON plan_comments(floor_plan_id, note_id)`,
      // What each user has read (kind 'note' or 'comment').
      `CREATE TABLE plan_reads (
        user_id INTEGER NOT NULL REFERENCES users(id),
        kind TEXT NOT NULL CHECK (kind IN ('note','comment')),
        item_id INTEGER NOT NULL,
        read_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (user_id, kind, item_id)
      )`,
    ],
  },
  {
    id: 10,
    name: 'deal collaborators',
    sql: [
      // People the deal's owner lets edit parts of it: the inputs, Scope Mode (room types), the deliverables.
      `CREATE TABLE deal_collaborators (
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        user_id INTEGER NOT NULL REFERENCES users(id),
        can_inputs INTEGER NOT NULL DEFAULT 0,
        can_scope INTEGER NOT NULL DEFAULT 0,
        can_deliverables INTEGER NOT NULL DEFAULT 0,
        added_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (deal_id, user_id)
      )`,
      `CREATE INDEX idx_deal_collaborators_user ON deal_collaborators(user_id)`,
      // Deals created before owners were recorded go to the first admin, to hand out.
      `UPDATE deals SET owner_id = (SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1) WHERE owner_id IS NULL`,
    ],
  },
  {
    id: 11,
    name: 'notes on tagged rooms',
    sql: [
      // A note on one or more tagged rooms (Scope Mode badges, by their mark ids in the draft's room types).
      `CREATE TABLE tag_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        quote_id INTEGER NOT NULL REFERENCES quotes(id),
        mark_ids TEXT NOT NULL,
        body TEXT NOT NULL,
        author_id INTEGER NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_tag_notes_quote ON tag_notes(quote_id)`,
    ],
  },
  {
    id: 12,
    name: 'room numbers read from floor plans',
    sql: [
      // What "Fill numbers from plan" read from the file (JSON: numbers and where they sit, by page), saved so it's read once.
      `ALTER TABLE floor_plans ADD COLUMN labels TEXT`,
    ],
  },
  {
    id: 13,
    name: 'deal details',
    sql: [
      // The deal's details (legal entity, geography, HubSpot link, signatories, projected close date) as JSON.
      `ALTER TABLE deals ADD COLUMN details TEXT`,
    ],
  },
  {
    id: 14,
    name: 'proposal comments',
    sql: [
      // Comments on a business case: on a page, a section of a page, or general (page null). Kept with the deal; the
      // version they were made on is noted. Replies point at their thread (parent_id).
      `CREATE TABLE proposal_comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        version_id INTEGER REFERENCES quote_versions(id),
        version_no INTEGER,
        parent_id INTEGER REFERENCES proposal_comments(id),
        page TEXT,
        block TEXT,
        target_label TEXT,
        body TEXT NOT NULL,
        mentions TEXT NOT NULL DEFAULT '[]',
        author_id INTEGER NOT NULL REFERENCES users(id),
        resolved_at TEXT,
        resolved_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_proposal_comments_deal ON proposal_comments(deal_id, parent_id)`,
      // Mentions a user has read (for the Notifications panel).
      `CREATE TABLE comment_reads (
        user_id INTEGER NOT NULL REFERENCES users(id),
        comment_id INTEGER NOT NULL,
        read_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (user_id, comment_id)
      )`,
    ],
  },
  {
    id: 15,
    name: 'inputs comments',
    sql: [
      // 'deliverable' (the business case) or 'inputs' (the deal page; page = the input section's id). An inputs comment
      // made on unsaved changes has no version (shown as "draft").
      `ALTER TABLE proposal_comments ADD COLUMN area TEXT NOT NULL DEFAULT 'deliverable'`,
    ],
  },
  {
    id: 16,
    name: 'deal tasks and notifications',
    sql: [
      // Tasks on a deal: any number of assignees (or none), optional due date (no time) and priority.
      `CREATE TABLE deal_tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        title TEXT NOT NULL,
        assignees TEXT NOT NULL DEFAULT '[]',
        priority TEXT CHECK (priority IN ('low','medium','high')),
        due_date TEXT,
        created_by INTEGER NOT NULL REFERENCES users(id),
        completed_at TEXT,
        completed_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_deal_tasks_deal ON deal_tasks(deal_id)`,
      // A user's notifications that aren't comments or plan notes: a task assigned to them, a task overdue
      // (step = 1, 2, 3 … for 3, 6, 9 … days past due).
      `CREATE TABLE user_notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id),
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        kind TEXT NOT NULL,
        task_id INTEGER,
        step INTEGER NOT NULL DEFAULT 0,
        actor_id INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        read_at TEXT,
        UNIQUE (user_id, kind, task_id, step)
      )`,
      `CREATE INDEX idx_user_notifications_user ON user_notifications(user_id, read_at)`,
    ],
  },
  {
    id: 17,
    name: 'business case templates',
    sql: [
      // A business case layout and wording for a kind of reader (persona). No numbers: each deal fills it in.
      `CREATE TABLE bc_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        persona TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        edits_json TEXT NOT NULL DEFAULT '{}',
        layout_json TEXT NOT NULL DEFAULT '{}',
        owner_id INTEGER NOT NULL REFERENCES users(id),
        shared INTEGER NOT NULL DEFAULT 1,
        updated_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
    ],
  },
  {
    id: 18,
    name: 'E-Call purchase prices from the pricing workbook',
    sql: [
      // Buying E-Call: $165 (Bluetooth) and $480 (Inovonics) per bed, where the price book still has the first figures.
      `UPDATE products SET list_price = 165 WHERE sku = 'CAPEX-ECALL-INSTALL-BLE' AND list_price = 115`,
      `UPDATE products SET list_price = 480 WHERE sku = 'CAPEX-ECALL-INSTALL-INOVONICS' AND list_price = 170`,
    ],
  },
  {
    id: 19,
    name: 'E-Call device price replaced by the system-specific device prices',
    sql: [`DELETE FROM products WHERE sku = 'ECALL-DEVICE'`],
  },
  {
    id: 20,
    name: 'proposal links shared with prospects',
    sql: [
      // One link per deal, showing one saved version, for the emails listed (and, optionally, a 6-digit code).
      `CREATE TABLE share_links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        version_id INTEGER NOT NULL REFERENCES quote_versions(id),
        token TEXT NOT NULL UNIQUE,
        expires_on TEXT NOT NULL,
        allow_comments INTEGER NOT NULL DEFAULT 1,
        allow_pdf INTEGER NOT NULL DEFAULT 1,
        access_code TEXT,
        created_by INTEGER NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        revoked_at TEXT
      )`,
      `CREATE INDEX idx_share_links_deal ON share_links(deal_id)`,
      // Who may open it, and when they did.
      `CREATE TABLE share_link_emails (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        link_id INTEGER NOT NULL REFERENCES share_links(id),
        email TEXT NOT NULL,
        first_opened_at TEXT,
        last_opened_at TEXT,
        views INTEGER NOT NULL DEFAULT 0,
        UNIQUE (link_id, email)
      )`,
      // A prospect's comment (author_id is then the deal's owner, for the joins; prospect_email says who wrote it).
      // Threads a prospect starts are shared: everyone on the link sees them and the team's replies.
      `ALTER TABLE proposal_comments ADD COLUMN prospect_email TEXT`,
      `ALTER TABLE proposal_comments ADD COLUMN prospect_name TEXT`,
      `ALTER TABLE proposal_comments ADD COLUMN share_link_id INTEGER`,
    ],
  },
  {
    id: 21,
    name: 'emails to prospects',
    sql: [
      // The share email: the proposal's name, the opening line ({first name} filled in) and an optional note.
      // verify_email: sign-in also needs a 6-digit code emailed to them (replaces the rep-sent access_code).
      `ALTER TABLE share_links ADD COLUMN proposal_name TEXT`,
      `ALTER TABLE share_links ADD COLUMN intro TEXT`,
      `ALTER TABLE share_links ADD COLUMN note TEXT`,
      `ALTER TABLE share_links ADD COLUMN verify_email INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE share_link_emails ADD COLUMN name TEXT`,
      `ALTER TABLE share_link_emails ADD COLUMN emailed_at TEXT`,
      `ALTER TABLE share_link_emails ADD COLUMN last_seen_at TEXT`,
      `ALTER TABLE share_link_emails ADD COLUMN mute_replies INTEGER NOT NULL DEFAULT 0`,
      // Sign-in codes (hashed), 10 minutes each.
      `CREATE TABLE share_link_codes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        link_id INTEGER NOT NULL REFERENCES share_links(id),
        email TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        used_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_share_link_codes ON share_link_codes(link_id, email)`,
      // The team's replies and comments a prospect gets by email: held a few minutes so several go as one.
      // Items with the same email_id went (or will go) in one email; status: scheduled, seen (dropped), canceled.
      `CREATE TABLE prospect_mail (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        link_id INTEGER NOT NULL REFERENCES share_links(id),
        email TEXT NOT NULL,
        comment_id INTEGER NOT NULL,
        kind TEXT NOT NULL,
        email_id TEXT,
        send_at TEXT,
        status TEXT NOT NULL DEFAULT 'scheduled',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_prospect_mail ON prospect_mail(link_id, email, status)`,
    ],
  },
  {
    id: 22,
    name: 'questions for prospects',
    sql: [
      // Questions the team asks the prospect on the shared link (per deal). Answered by buttons, a text box, or both;
      // the first answer counts for everyone, and is logged as a prospect comment (answer_comment_id).
      `CREATE TABLE deal_questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        position INTEGER NOT NULL DEFAULT 0,
        body TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'buttons',
        options TEXT NOT NULL DEFAULT '[]',
        page TEXT,
        page_label TEXT,
        allow_change INTEGER NOT NULL DEFAULT 1,
        created_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        deleted_at TEXT,
        answer_comment_id INTEGER,
        answer_choice TEXT,
        answer_text TEXT,
        answered_email TEXT,
        answered_name TEXT,
        answered_at TEXT
      )`,
      `CREATE INDEX idx_deal_questions ON deal_questions(deal_id, position)`,
      // A comment that answers (or changes the answer to) a question.
      `ALTER TABLE proposal_comments ADD COLUMN question_id INTEGER`,
    ],
  },
  {
    id: 23,
    name: 'resources tab and profiles',
    sql: [
      // What prospects (and teammates) see of a user: title, contact, scheduling link, a short bio and a photo.
      `CREATE TABLE user_profiles (
        user_id INTEGER PRIMARY KEY REFERENCES users(id),
        title TEXT,
        phone TEXT,
        scheduling_url TEXT,
        linkedin TEXT,
        bio TEXT,
        show_phone INTEGER NOT NULL DEFAULT 1,
        book_default INTEGER NOT NULL DEFAULT 1,
        email_on_open INTEGER NOT NULL DEFAULT 0,
        photo BLOB,
        photo_mime TEXT,
        photo_updated_at TEXT,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      // A deal's Resources tab: its name, the Your Team page (heading, note, main contact, teammates), its sections.
      `CREATE TABLE deal_rooms (
        deal_id INTEGER PRIMARY KEY REFERENCES deals(id),
        enabled INTEGER NOT NULL DEFAULT 1,
        tab_name TEXT,
        heading TEXT,
        note TEXT,
        contact_user_id INTEGER REFERENCES users(id),
        show_booking INTEGER NOT NULL DEFAULT 1,
        team TEXT NOT NULL DEFAULT '[]',
        sections TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      // The cards on it: an uploaded file or video, an embedded video, a link, a one pager or a scoped floor plan,
      // each with the blocks shown under it.
      `CREATE TABLE deal_resources (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        section_id TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        hidden INTEGER NOT NULL DEFAULT 0,
        allow_download INTEGER NOT NULL DEFAULT 1,
        url TEXT,
        file_id INTEGER,
        plan_id INTEGER,
        page_id TEXT,
        meta TEXT NOT NULL DEFAULT '{}',
        blocks TEXT NOT NULL DEFAULT '[]',
        created_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        deleted_at TEXT
      )`,
      `CREATE INDEX idx_deal_resources ON deal_resources(deal_id, section_id, position)`,
      // Uploaded files: in Cloudflare R2 when it's set up (r2_key), else in the database in chunks.
      `CREATE TABLE stored_files (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        name TEXT NOT NULL,
        mime TEXT NOT NULL,
        size INTEGER NOT NULL,
        r2_key TEXT,
        chunks INTEGER NOT NULL DEFAULT 0,
        complete INTEGER NOT NULL DEFAULT 0,
        created_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE stored_file_chunks (
        file_id INTEGER NOT NULL REFERENCES stored_files(id),
        idx INTEGER NOT NULL,
        data BLOB NOT NULL,
        PRIMARY KEY (file_id, idx)
      )`,
      // What a signed-in prospect looked at: opens, time (heartbeats), video watched, downloads, link clicks, and
      // proposal pages. target: team | item | proposal.
      `CREATE TABLE resource_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        link_id INTEGER NOT NULL REFERENCES share_links(id),
        deal_id INTEGER NOT NULL,
        email TEXT NOT NULL,
        target TEXT NOT NULL,
        resource_id INTEGER,
        kind TEXT NOT NULL,
        value REAL NOT NULL DEFAULT 0,
        detail TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_resource_events ON resource_events(deal_id, created_at)`,
    ],
  },
  {
    id: 24,
    name: 'agreement requests',
    sql: [
      // A prospect asking for the agreement from the shared link: what they confirmed or changed (JSON), and a note.
      `CREATE TABLE agreement_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        link_id INTEGER NOT NULL REFERENCES share_links(id),
        email TEXT NOT NULL,
        name TEXT,
        payload TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_agreement_requests ON agreement_requests(deal_id, email)`,
    ],
  },
  {
    id: 25,
    name: 'agreement request follow-up',
    sql: [
      // Which saved version the prospect was looking at, and the rep's side: sent (and by whom) or snoozed.
      `ALTER TABLE agreement_requests ADD COLUMN version_id INTEGER`,
      `ALTER TABLE agreement_requests ADD COLUMN sent_at TEXT`,
      `ALTER TABLE agreement_requests ADD COLUMN sent_by INTEGER REFERENCES users(id)`,
      `ALTER TABLE agreement_requests ADD COLUMN snoozed_until TEXT`,
    ],
  },
  {
    id: 26,
    name: 'deal room novelty mode',
    sql: [
      // Teton Novelty Mode: the prospect sees their resources as cards like the Teton dashboard (off by default).
      `ALTER TABLE deal_rooms ADD COLUMN novelty INTEGER NOT NULL DEFAULT 0`,
    ],
  },
  {
    id: 27,
    name: 'saved card images',
    sql: [
      // A rep's own images for deal room cards (logos, headshots): small, already resized by the browser, reusable on any deal.
      // Served publicly by an unguessable key, since prospects see them on cards. A deleted one leaves the library but keeps serving.
      `CREATE TABLE card_images (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id),
        key TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        mime TEXT NOT NULL,
        size INTEGER NOT NULL,
        data BLOB NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        deleted_at TEXT
      )`,
      `CREATE INDEX idx_card_images_user ON card_images(user_id)`,
    ],
  },
  {
    id: 28,
    name: 'price book overhaul (official sheet)',
    sql: [
      // Prices from the official Teton pricing sheet, where nobody has changed them since (new products are seeded on deploy).
      `UPDATE products SET list_price = 4570, updated_at = datetime('now') WHERE sku = 'CAPEX-BASE' AND list_price = 4600`,
      `UPDATE products SET list_price = 240, updated_at = datetime('now') WHERE sku = 'CAPEX-ECALL-INSTALL-BLE' AND list_price = 165`,
      `UPDATE products SET description = 'Older deals only: common areas priced as a markup on rooms-only. New deals price common-area sensors each.' WHERE sku = 'COVERAGE-FULL-FACILITY'`,
      `UPDATE products SET description = 'Ambient monitoring platform, support and analytics, per bed per month (Teton One).' WHERE sku = 'TETON-PLATFORM'`,
      // Price book settings that aren't prices: how equipment purchases bill software & services by default.
      `CREATE TABLE price_book_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_by INTEGER REFERENCES users(id)
      )`,
      `INSERT INTO price_book_settings (key, value) VALUES ('capex.softwareBilling', 'monthly')`,
    ],
  },
  {
    id: 29,
    name: 'price book market prices',
    sql: [
      // Reference prices outside the US (from the official pricing sheet): a price, or not sold there. US prices stay in products.
      `CREATE TABLE product_market_prices (
        sku TEXT NOT NULL,
        market TEXT NOT NULL,
        price REAL,
        not_sold INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_by INTEGER REFERENCES users(id),
        PRIMARY KEY (sku, market)
      )`,
    ],
  },
  {
    id: 30,
    name: 'price book SKUs and history',
    sql: [
      // The SKU reps see (editable); products.sku stays the system key the pricing uses.
      `ALTER TABLE products ADD COLUMN item_code TEXT`,
      `CREATE UNIQUE INDEX idx_products_item_code ON products(item_code)`,
      // Every change to an item: its SKU, its US list price, or a market's reference price.
      `CREATE TABLE product_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sku TEXT NOT NULL,
        field TEXT NOT NULL,
        old_value TEXT,
        new_value TEXT,
        user_id INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_product_history ON product_history(sku, id)`,
    ],
  },
  {
    id: 31,
    name: 'archived deals',
    sql: [
      // Archived: out of the Active list, read-only, links off. Kept in full; unarchiving brings it back.
      `ALTER TABLE deals ADD COLUMN archived_at TEXT`,
      `ALTER TABLE deals ADD COLUMN archived_by INTEGER REFERENCES users(id)`,
      `ALTER TABLE deals ADD COLUMN archive_reason TEXT`,
      `ALTER TABLE deals ADD COLUMN archive_note TEXT`,
      // Links turned off by archiving (turned back on by unarchiving).
      `ALTER TABLE share_links ADD COLUMN archived_off INTEGER NOT NULL DEFAULT 0`,
    ],
  },
  {
    id: 32,
    name: 'deal seen markers',
    sql: [
      // When each person last opened each deal: comments by others after it are "new" (the Deals page bubble).
      `CREATE TABLE deal_seen (
        user_id INTEGER NOT NULL REFERENCES users(id),
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        seen_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (user_id, deal_id)
      )`,
      // Start everyone as caught up, so existing deals don't all light up at once.
      `INSERT INTO deal_seen (user_id, deal_id) SELECT u.id, d.id FROM users u CROSS JOIN deals d`,
    ],
  },
  {
    id: 33,
    name: 'core products line-up',
    sql: [
      // What each core product adds to a deal (lib/pricing/lineup). Every save is a new version; the newest is current.
      // No rows: the built-in default line-up (today's rules).
      `CREATE TABLE lineup_versions (
        version INTEGER PRIMARY KEY,
        lineup_json TEXT NOT NULL,
        created_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
    ],
  },
  {
    id: 34,
    name: 'item details',
    sql: [
      // How each item bills and what one unit is (built-in items are filled in by migrate(); admins can edit them),
      // and for items added in the price book: what the quantity is, how pilots treat it, and where it sits.
      `ALTER TABLE products ADD COLUMN billing TEXT CHECK (billing IN ('monthly','once','years'))`,
      `ALTER TABLE products ADD COLUMN every_years INTEGER`,
      `ALTER TABLE products ADD COLUMN per_unit TEXT`,
      `ALTER TABLE products ADD COLUMN counted TEXT`,
      `ALTER TABLE products ADD COLUMN pilot_rule TEXT`,
      `ALTER TABLE products ADD COLUMN category TEXT`,
      `ALTER TABLE products ADD COLUMN sub TEXT`,
      `ALTER TABLE products ADD COLUMN generic INTEGER NOT NULL DEFAULT 0`,
    ],
  },
  {
    id: 35,
    name: 'item icons',
    sql: [
      // An icon from the icon pack and its tile tint, picked in the price book (unset: the icon its category gives).
      `ALTER TABLE products ADD COLUMN icon TEXT`,
      `ALTER TABLE products ADD COLUMN icon_tint TEXT`,
    ],
  },
  {
    id: 36,
    name: 'role permissions',
    sql: [
      // Roles & permissions: a role's value for a permission, where an admin changed it from the default (the
      // defaults live in lib/auth/permissions.ts). Admin is never stored: it has everything.
      `CREATE TABLE role_permissions (
        role TEXT NOT NULL CHECK (role IN ('rep','deal_desk','vp_sales','ceo')),
        capability TEXT NOT NULL,
        value TEXT NOT NULL CHECK (value IN ('all','collab','own','off','on')),
        updated_by INTEGER REFERENCES users(id),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (role, capability)
      )`,
    ],
  },
  {
    id: 37,
    name: 'custom roles',
    sql: [
      // Roles become rows admins can add, rename, reorder and delete. `key` never changes (users and permissions point
      // at it); `name` is what everyone sees. A custom role takes its defaults for permissions added later from
      // `based_on` (a built-in role, or NULL for "nothing").
      `CREATE TABLE roles (
        key TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        sort INTEGER NOT NULL,
        based_on TEXT,
        builtin INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `INSERT INTO roles (key, name, description, sort, builtin) VALUES
        ('rep', 'Sales rep', 'Owns deals, builds proposals, works with prospects', 10, 1),
        ('deal_desk', 'RevOps', 'Scoping, agreements, first-tier approvals', 20, 1),
        ('vp_sales', 'VP Sales', 'Sales leadership, higher-tier approvals', 30, 1),
        ('ceo', 'CEO', 'Top-tier approvals', 40, 1),
        ('admin', 'Admin', 'Everything, always. Runs users, the price book and permissions.', 1000, 1)`,
      // users.role keeps its fixed list (rebuilding the users table isn't worth the risk); role_key holds any role and
      // is what the app reads. For a custom role, users.role holds a built-in stand-in.
      `ALTER TABLE users ADD COLUMN role_key TEXT`,
      `UPDATE users SET role_key = role`,
      // role_permissions: any role (rebuilt without the fixed list; nothing references it).
      `CREATE TABLE role_permissions_new (
        role TEXT NOT NULL,
        capability TEXT NOT NULL,
        value TEXT NOT NULL CHECK (value IN ('all','collab','own','off','on')),
        updated_by INTEGER REFERENCES users(id),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (role, capability)
      )`,
      `INSERT INTO role_permissions_new SELECT role, capability, value, updated_by, updated_at FROM role_permissions`,
      `DROP TABLE role_permissions`,
      `ALTER TABLE role_permissions_new RENAME TO role_permissions`,
    ],
  },
  {
    id: 38,
    name: 'duplicated deals',
    sql: [
      // A deal made by duplicating another: which deal and version it came from (for the banner and Version History).
      `ALTER TABLE deals ADD COLUMN duplicated_from_deal INTEGER`,
      `ALTER TABLE deals ADD COLUMN duplicated_from_name TEXT`,
      `ALTER TABLE deals ADD COLUMN duplicated_from_version INTEGER`,
    ],
  },
  {
    id: 39,
    name: 'agreement rounds',
    sql: [
      // One agreement per deal, worked out in rounds of Word files (V1: everyone edits in Word).
      `CREATE TABLE agreement_docs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL UNIQUE REFERENCES deals(id),
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','with_prospect','with_teton','final','signed')),
        title TEXT,
        settings TEXT NOT NULL DEFAULT '{}',
        prospect_accepted_round INTEGER,
        prospect_accepted_by TEXT,
        prospect_accepted_at TEXT,
        final_file_id INTEGER REFERENCES stored_files(id),
        finalized_by INTEGER REFERENCES users(id),
        finalized_at TEXT,
        signed_by INTEGER REFERENCES users(id),
        signed_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      // A round: one side's Word file. Teton rounds are uploaded by Teton; prospect rounds by their reviewers. A round
      // is 'sent' once it goes to the other side (a prospect upload waits for a lead reviewer to send it).
      `CREATE TABLE agreement_rounds (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        agreement_id INTEGER NOT NULL REFERENCES agreement_docs(id),
        no INTEGER NOT NULL,
        side TEXT NOT NULL CHECK (side IN ('teton','prospect')),
        file_id INTEGER NOT NULL REFERENCES stored_files(id),
        file_name TEXT NOT NULL,
        doc_json TEXT NOT NULL,
        note TEXT,
        uploaded_by INTEGER REFERENCES users(id),
        uploaded_email TEXT,
        uploaded_name TEXT,
        sent_at TEXT,
        sent_by_email TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (agreement_id, no)
      )`,
      // Each change in a round (tracked in Word, or found by comparing with the previous round) and its decision.
      `CREATE TABLE agreement_changes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        round_id INTEGER NOT NULL REFERENCES agreement_rounds(id),
        cid TEXT NOT NULL,
        kind TEXT NOT NULL,
        author TEXT,
        changed_at TEXT,
        deleted TEXT NOT NULL DEFAULT '',
        inserted TEXT NOT NULL DEFAULT '',
        paragraph INTEGER,
        before_text TEXT NOT NULL DEFAULT '',
        after_text TEXT NOT NULL DEFAULT '',
        commercial INTEGER NOT NULL DEFAULT 0,
        decision TEXT CHECK (decision IN ('accepted','rejected')),
        decided_by INTEGER REFERENCES users(id),
        decided_email TEXT,
        decided_at TEXT,
        UNIQUE (round_id, cid)
      )`,
      // Notes on the agreement, a round or one change: Teton-only ('internal') or seen by the prospect ('shared').
      `CREATE TABLE agreement_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        agreement_id INTEGER NOT NULL REFERENCES agreement_docs(id),
        round_id INTEGER REFERENCES agreement_rounds(id),
        change_id INTEGER REFERENCES agreement_changes(id),
        visibility TEXT NOT NULL CHECK (visibility IN ('internal','shared')),
        body TEXT NOT NULL,
        author_id INTEGER REFERENCES users(id),
        author_email TEXT,
        author_name TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      // The prospect's people on the agreement: what they can do, which tabs they see, who invited them.
      `CREATE TABLE agreement_people (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        email TEXT NOT NULL,
        name TEXT,
        organization TEXT,
        level TEXT NOT NULL DEFAULT 'none' CHECK (level IN ('none','view','comment','redline','lead')),
        show_proposal INTEGER NOT NULL DEFAULT 1,
        show_resources INTEGER NOT NULL DEFAULT 1,
        invited_by_email TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (deal_id, email)
      )`,
      // What happened (for Recent activity and the owner's notifications).
      `CREATE TABLE agreement_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        agreement_id INTEGER NOT NULL REFERENCES agreement_docs(id),
        kind TEXT NOT NULL,
        message TEXT NOT NULL,
        actor_id INTEGER REFERENCES users(id),
        actor_email TEXT,
        actor_name TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
    ],
  },
  {
    id: 40,
    name: 'draft save tab',
    sql: [
      // The browser tab that last saved the draft: its own saves never count as a conflict with itself.
      `ALTER TABLE quote_versions ADD COLUMN draft_tab TEXT`,
    ],
  },
  {
    id: 41,
    name: 'agreement documents',
    sql: [
      // Several documents per deal's agreement (MSA, Order Form, any other), each with its own rounds, turn and final.
      // agreement_docs stays the deal-level record: who can invite, and signed (once every needed document is final).
      `CREATE TABLE agreement_documents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        agreement_id INTEGER NOT NULL REFERENCES agreement_docs(id),
        kind TEXT NOT NULL DEFAULT 'other',
        name TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        skipped INTEGER NOT NULL DEFAULT 0,
        skip_note TEXT,
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','with_prospect','with_teton','final')),
        title TEXT,
        prospect_accepted_round INTEGER,
        prospect_accepted_by TEXT,
        prospect_accepted_at TEXT,
        final_file_id INTEGER REFERENCES stored_files(id),
        finalized_by INTEGER REFERENCES users(id),
        finalized_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_agreement_documents ON agreement_documents(agreement_id, position)`,
      // Existing agreements become the deal's MSA (same id, so rounds, notes and events point at it), with an Order Form beside it.
      `INSERT INTO agreement_documents (id, agreement_id, kind, name, position, status, title, prospect_accepted_round, prospect_accepted_by, prospect_accepted_at, final_file_id, finalized_by, finalized_at, created_at, updated_at)
        SELECT id, id, 'msa', 'Master Services Agreement', 0, CASE WHEN status = 'signed' THEN 'final' ELSE status END, title, prospect_accepted_round, prospect_accepted_by, prospect_accepted_at, final_file_id, finalized_by, finalized_at, created_at, updated_at FROM agreement_docs`,
      `INSERT INTO agreement_documents (agreement_id, kind, name, position) SELECT id, 'order_form', 'Order Form', 1 FROM agreement_docs`,
      // Rounds are numbered per document: rebuilt with document_id and UNIQUE (document_id, no). Changes and notes
      // reference agreement_rounds by name. Foreign keys are checked at commit, once the rows are back under that name.
      `PRAGMA defer_foreign_keys = ON`,
      `CREATE TABLE agreement_rounds_copy AS SELECT * FROM agreement_rounds`,
      `DROP TABLE agreement_rounds`,
      `CREATE TABLE agreement_rounds (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        agreement_id INTEGER NOT NULL REFERENCES agreement_docs(id),
        document_id INTEGER REFERENCES agreement_documents(id),
        no INTEGER NOT NULL,
        side TEXT NOT NULL CHECK (side IN ('teton','prospect')),
        file_id INTEGER NOT NULL REFERENCES stored_files(id),
        file_name TEXT NOT NULL,
        doc_json TEXT NOT NULL,
        note TEXT,
        uploaded_by INTEGER REFERENCES users(id),
        uploaded_email TEXT,
        uploaded_name TEXT,
        sent_at TEXT,
        sent_by_email TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (document_id, no)
      )`,
      `INSERT INTO agreement_rounds (id, agreement_id, document_id, no, side, file_id, file_name, doc_json, note, uploaded_by, uploaded_email, uploaded_name, sent_at, sent_by_email, created_at)
        SELECT id, agreement_id, agreement_id, no, side, file_id, file_name, doc_json, note, uploaded_by, uploaded_email, uploaded_name, sent_at, sent_by_email, created_at FROM agreement_rounds_copy`,
      `DROP TABLE agreement_rounds_copy`,
      `ALTER TABLE agreement_notes ADD COLUMN document_id INTEGER REFERENCES agreement_documents(id)`,
      `UPDATE agreement_notes SET document_id = agreement_id`,
      `ALTER TABLE agreement_events ADD COLUMN document_id INTEGER REFERENCES agreement_documents(id)`,
      `UPDATE agreement_events SET document_id = agreement_id`,
      // Settings that aren't prices (the default documents of a new deal's agreement, for now).
      `CREATE TABLE app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_by INTEGER REFERENCES users(id)
      )`,
    ],
  },
  {
    id: 42,
    name: 'agreement recipients',
    sql: [
      // A prospect person's job title (asked for when Teton adds them while sending a round).
      `ALTER TABLE agreement_people ADD COLUMN title TEXT`,
      // Who Teton sent a round to (JSON list of emails), so the next send starts from the same people.
      `ALTER TABLE agreement_rounds ADD COLUMN sent_to TEXT`,
    ],
  },
  {
    id: 43,
    name: 'agreement review requests',
    sql: [
      // A prospect upload waiting on their side: the lead reviewer asked to look at it first (and their note), or the
      // note a lead reviewer sent it back with.
      `ALTER TABLE agreement_rounds ADD COLUMN review_by TEXT`,
      `ALTER TABLE agreement_rounds ADD COLUMN review_note TEXT`,
      `ALTER TABLE agreement_rounds ADD COLUMN returned_by TEXT`,
      `ALTER TABLE agreement_rounds ADD COLUMN returned_note TEXT`,
      // Events only the prospect's side sees (drafts and reviews before anything is sent to Teton).
      `ALTER TABLE agreement_events ADD COLUMN prospect_only INTEGER NOT NULL DEFAULT 0`,
      `UPDATE agreement_events SET prospect_only = 1 WHERE kind = 'prospect_upload'`,
      `DELETE FROM user_notifications WHERE kind = 'agreement_event' AND task_id IN (SELECT id FROM agreement_events WHERE kind = 'prospect_upload')`,
    ],
  },
  {
    id: 44,
    name: 'agreement versions',
    sql: [
      // Starting a document over keeps its negotiation so far as a numbered previous version (read-only); the
      // document starts again at round 1. Rounds are numbered per document and version.
      `PRAGMA defer_foreign_keys = ON`,
      `CREATE TABLE agreement_rounds_copy AS SELECT * FROM agreement_rounds`,
      `DROP TABLE agreement_rounds`,
      `CREATE TABLE agreement_rounds (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        agreement_id INTEGER NOT NULL REFERENCES agreement_docs(id),
        document_id INTEGER REFERENCES agreement_documents(id),
        version INTEGER NOT NULL DEFAULT 1,
        no INTEGER NOT NULL,
        side TEXT NOT NULL CHECK (side IN ('teton','prospect')),
        file_id INTEGER NOT NULL REFERENCES stored_files(id),
        file_name TEXT NOT NULL,
        doc_json TEXT NOT NULL,
        note TEXT,
        uploaded_by INTEGER REFERENCES users(id),
        uploaded_email TEXT,
        uploaded_name TEXT,
        sent_at TEXT,
        sent_by_email TEXT,
        sent_to TEXT,
        review_by TEXT,
        review_note TEXT,
        returned_by TEXT,
        returned_note TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (document_id, version, no)
      )`,
      `INSERT INTO agreement_rounds (id, agreement_id, document_id, version, no, side, file_id, file_name, doc_json, note, uploaded_by, uploaded_email, uploaded_name, sent_at, sent_by_email, sent_to, review_by, review_note, returned_by, returned_note, created_at)
        SELECT id, agreement_id, document_id, 1, no, side, file_id, file_name, doc_json, note, uploaded_by, uploaded_email, uploaded_name, sent_at, sent_by_email, sent_to, review_by, review_note, returned_by, returned_note, created_at FROM agreement_rounds_copy`,
      `DROP TABLE agreement_rounds_copy`,
      `ALTER TABLE agreement_documents ADD COLUMN version INTEGER NOT NULL DEFAULT 1`,
      // One row per retired version: why, who, and how it stood.
      `CREATE TABLE agreement_versions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        document_id INTEGER NOT NULL REFERENCES agreement_documents(id),
        version INTEGER NOT NULL,
        reason TEXT NOT NULL,
        status TEXT NOT NULL,
        title TEXT,
        rounds INTEGER NOT NULL DEFAULT 0,
        final_file_id INTEGER REFERENCES stored_files(id),
        prospect_sees INTEGER NOT NULL DEFAULT 1,
        retired_by INTEGER REFERENCES users(id),
        retired_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (document_id, version)
      )`,
    ],
  },
  {
    id: 45,
    name: 'email templates',
    sql: [
      // Admin-edited wording and on/off switches for the emails to prospects (Templates → Emails). Only changes are
      // stored; the defaults live in code.
      `CREATE TABLE email_templates (
        key TEXT PRIMARY KEY,
        enabled INTEGER NOT NULL DEFAULT 0,
        text TEXT NOT NULL DEFAULT '{}',
        updated_by INTEGER REFERENCES users(id),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      // Teton's replies on the agreement, held a few minutes and grouped into one email per person.
      `CREATE TABLE agreement_mail (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        email TEXT NOT NULL,
        note_id INTEGER NOT NULL,
        email_id TEXT,
        send_at TEXT,
        status TEXT NOT NULL DEFAULT 'scheduled',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_agreement_mail ON agreement_mail(deal_id, email, status)`,
    ],
  },
  {
    id: 46,
    name: 'deal room only links, proposal requests',
    sql: [
      // What a link shows: 'both' (proposal + deal room) or 'room' (the deal room only, no proposal yet). A room-only
      // link still points at a version of the deal (the draft when nothing is saved), so floor plans and comments work.
      `ALTER TABLE share_links ADD COLUMN content TEXT NOT NULL DEFAULT 'both'`,
      // A prospect asking for a proposal from a room-only link. Never written to the deal: the owner is emailed and
      // notified, and the deal page shows a banner until the proposal is shared (or marked sent).
      `CREATE TABLE proposal_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        link_id INTEGER NOT NULL REFERENCES share_links(id),
        email TEXT NOT NULL,
        name TEXT,
        payload TEXT NOT NULL DEFAULT '{}',
        sent_at TEXT,
        sent_by INTEGER REFERENCES users(id),
        snoozed_until TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_proposal_requests ON proposal_requests(deal_id, sent_at)`,
    ],
  },
  {
    id: 47,
    name: 'content library',
    sql: [
      // Categories (tabs in the library, a filter when adding to a deal room), in order.
      `CREATE TABLE library_categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `INSERT INTO library_categories (name, position) VALUES ('Decks & documents', 1), ('Case studies', 2), ('Videos', 3), ('Links', 4)`,
      // The library's own files (not tied to a deal): in R2 when it's set up, else in chunks. Adding an item to a deal
      // room copies it into that deal's files (sharing the R2 object).
      `CREATE TABLE library_files (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        mime TEXT NOT NULL,
        size INTEGER NOT NULL,
        r2_key TEXT,
        chunks INTEGER NOT NULL DEFAULT 0,
        complete INTEGER NOT NULL DEFAULT 0,
        created_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE library_file_chunks (
        file_id INTEGER NOT NULL REFERENCES library_files(id),
        idx INTEGER NOT NULL,
        data BLOB NOT NULL,
        PRIMARY KEY (file_id, idx)
      )`,
      // An item: a file, video, embed or link, with its category, product and tags.
      `CREATE TABLE library_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        category_id INTEGER REFERENCES library_categories(id),
        product TEXT,
        tags TEXT NOT NULL DEFAULT '[]',
        url TEXT,
        file_id INTEGER REFERENCES library_files(id),
        created_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        archived_at TEXT
      )`,
      // Earlier files of an item (kept when it's replaced).
      `CREATE TABLE library_versions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        item_id INTEGER NOT NULL REFERENCES library_items(id),
        file_id INTEGER NOT NULL REFERENCES library_files(id),
        mode TEXT NOT NULL,
        replaced_by INTEGER REFERENCES users(id),
        replaced_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      // Which library item a deal room card came from (kept after the card is removed, for the item's history).
      `ALTER TABLE deal_resources ADD COLUMN library_item_id INTEGER`,
      `CREATE INDEX idx_deal_resources_library ON deal_resources(library_item_id)`,
      // "Save to the library?" after adding to a deal room: on unless they ticked "don't ask again".
      `ALTER TABLE users ADD COLUMN library_prompt INTEGER NOT NULL DEFAULT 1`,
    ],
  },
  {
    id: 48,
    name: 'link expiry starts at first email',
    sql: [
      // A link nobody has been emailed yet keeps its length here (days) and doesn't count down; the first email sets
      // expires_on from that day. NULL: counting down (expires_on is the last day).
      `ALTER TABLE share_links ADD COLUMN expiry_days INTEGER`,
    ],
  },
  {
    id: 49,
    name: 'e-signature',
    sql: [
      // The PDF a final document is signed as (the rep exports it from the clean Word file and uploads it).
      `ALTER TABLE agreement_documents ADD COLUMN final_pdf_id INTEGER REFERENCES stored_files(id)`,
      // One request to sign the deal's final documents (SignuDoc envelope): the prospect's signers in any order, then
      // Teton's countersigner. Teton keeps its own copies of the signed package and the audit certificate.
      `CREATE TABLE signature_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        envelope_id TEXT,
        status TEXT NOT NULL DEFAULT 'sent',
        countersigner_id INTEGER REFERENCES users(id),
        documents TEXT NOT NULL DEFAULT '[]',
        note TEXT,
        expires_on TEXT NOT NULL,
        reminder_days INTEGER NOT NULL DEFAULT 3,
        last_reminder_at TEXT,
        reason TEXT,
        package_file_id INTEGER REFERENCES stored_files(id),
        signed_file_id INTEGER REFERENCES stored_files(id),
        certificate_file_id INTEGER REFERENCES stored_files(id),
        synced_at TEXT,
        created_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        completed_at TEXT
      )`,
      `CREATE INDEX idx_signature_requests ON signature_requests(deal_id, status)`,
      `CREATE TABLE signature_signers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        request_id INTEGER NOT NULL REFERENCES signature_requests(id),
        side TEXT NOT NULL,
        ref TEXT NOT NULL,
        external_id TEXT,
        email TEXT NOT NULL,
        name TEXT NOT NULL,
        title TEXT,
        user_id INTEGER REFERENCES users(id),
        status TEXT NOT NULL DEFAULT 'waiting',
        viewed_at TEXT,
        signed_at TEXT
      )`,
      `CREATE INDEX idx_signature_signers ON signature_signers(request_id)`,
    ],
  },
  {
    id: 50,
    name: 'deal stages',
    sql: [
      // Scope approved (RevOps / admins): the counts it covers (scope_key; edits that change them void it) and the
      // table as approved. Withdrawn approvals stay for the history.
      `CREATE TABLE scope_approvals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        approved_by INTEGER NOT NULL REFERENCES users(id),
        approved_at TEXT NOT NULL DEFAULT (datetime('now')),
        note TEXT,
        scope_key TEXT NOT NULL,
        summary TEXT NOT NULL DEFAULT '{}',
        withdrawn_at TEXT,
        withdrawn_by INTEGER REFERENCES users(id)
      )`,
      `CREATE INDEX idx_scope_approvals ON scope_approvals(deal_id, id)`,
      // Steps done outside the app and logged by hand (e.g. the proposal emailed directly).
      `CREATE TABLE deal_stage_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        kind TEXT NOT NULL,
        note TEXT,
        created_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_deal_stage_events ON deal_stage_events(deal_id, kind)`,
      // When the deal first reached each stage (stages only move forward).
      `CREATE TABLE deal_stage_reached (
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        stage TEXT NOT NULL,
        reached_at TEXT NOT NULL,
        PRIMARY KEY (deal_id, stage)
      )`,
    ],
  },
  {
    id: 51,
    name: 'e-call pricing (commercial overview)',
    sql: [
      // The devices each E-Call price includes ({"wear":n,"wall":n}): wearables and wall-mounted devices.
      `ALTER TABLE products ADD COLUMN covers TEXT`,
      `UPDATE products SET covers = '{"wear":1,"wall":1}' WHERE sku IN ('ECALL-BLE', 'ECALL-INOVONICS', 'CAPEX-BASE-ECALL-BLE', 'CAPEX-BASE-ECALL-INOVONICS')`,
      `UPDATE products SET covers = '{"wear":0,"wall":0}' WHERE sku IN ('CAPEX-ECALL-INSTALL-BLE', 'CAPEX-ECALL-INSTALL-INOVONICS')`,
      // Prices from the Commercial Overview, where nobody has changed them since.
      `UPDATE products SET list_price = 115, updated_at = datetime('now') WHERE sku = 'CAPEX-ECALL-INSTALL-BLE' AND list_price IN (165, 240)`,
      `UPDATE products SET list_price = 170, updated_at = datetime('now') WHERE sku = 'CAPEX-ECALL-INSTALL-INOVONICS' AND list_price = 480`,
      `UPDATE products SET list_price = 75, updated_at = datetime('now') WHERE sku = 'ECALL-BLE-BUTTON' AND list_price = 100`,
      `UPDATE products SET list_price = 150, updated_at = datetime('now') WHERE sku = 'ECALL-INOVONICS-PENDANT' AND list_price = 160`,
      `UPDATE products SET name = 'Bluetooth wall button' WHERE sku = 'ECALL-BLE-BUTTON' AND name = 'Bluetooth wearable or wall button'`,
      `UPDATE products SET name = 'E-Call infrastructure and installation (Bluetooth/WiFi)', description = 'Buying E-Call: network, head end, install and onboarding, per bed, one-time. No devices: each is bought at its own price (then E-Call software per bed per month).' WHERE sku = 'CAPEX-ECALL-INSTALL-BLE'`,
      `UPDATE products SET name = 'E-Call infrastructure and installation (Inovonics)', description = 'Buying E-Call: network, head end, install and onboarding, per bed, one-time. No devices: each is bought at its own price (then E-Call software per bed per month).' WHERE sku = 'CAPEX-ECALL-INSTALL-INOVONICS'`,
      `UPDATE products SET description = 'E-Call device, each, one-time: additional on the subscription, or bought with E-Call (new or replacement).' WHERE sku IN ('ECALL-BLE-BUTTON', 'ECALL-INOVONICS-PENDANT', 'ECALL-INOVONICS-PULLCORD')`,
      // The purchase "E-Call device" item stays as the line-up's switch: devices are now priced by the device items.
      `UPDATE products SET name = 'E-Call devices (equipment purchase)', description = 'Devices bought with E-Call, each at its device item’s price (Bluetooth wearable or wall button, Inovonics pendant or pull-cord). This item’s own price isn’t used.' WHERE sku = 'CAPEX-ECALL-DEVICE'`,
    ],
  },
  {
    id: 52,
    name: 'proposal display names',
    sql: [
      // The names customers see in proposals: display name (tables, line items) and card name (unit price cards).
      `ALTER TABLE products ADD COLUMN display_name TEXT`,
      `ALTER TABLE products ADD COLUMN card_name TEXT`,
      // Today's proposal wording is filled in after the products are seeded (PROPOSAL_NAME_DEFAULTS, migrate.ts).
      `INSERT OR IGNORE INTO price_book_settings (key, value) VALUES ('family.mon', 'AI Resident Monitoring & Fall Prevention/Detection')`,
      `INSERT OR IGNORE INTO price_book_settings (key, value) VALUES ('family.ecall', 'Teton E-Call / Nurse Call')`,
    ],
  },
  {
    id: 53,
    name: 'cost book',
    sql: [
      // What it costs Teton to deliver (internal): published versions; the draft being edited lives in price_book_settings.
      `CREATE TABLE cost_book_versions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        version_no INTEGER NOT NULL UNIQUE,
        inputs_json TEXT NOT NULL,
        note TEXT,
        published_by INTEGER REFERENCES users(id),
        published_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
    ],
  },
  {
    id: 54,
    name: 'price book approval thresholds',
    sql: [
      // Per item: the prices that will need approval (lib/pricing/thresholds). Approval roles live in price_book_settings.
      `CREATE TABLE product_thresholds (
        sku TEXT PRIMARY KEY,
        thresholds_json TEXT NOT NULL,
        updated_by INTEGER REFERENCES users(id),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
    ],
  },  {
    id: 55,
    name: 'price book pilot pricing per item',
    sql: [
      // Per item: how pilot sites are charged, its default pilot price or credit, and whether reps can change it
      // (lib/pricing/pilot). Items added in the price book keep their rule in products.pilot_rule.
      `CREATE TABLE product_pilot (
        sku TEXT PRIMARY KEY,
        settings_json TEXT NOT NULL,
        updated_by INTEGER REFERENCES users(id),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
    ],
  },
  {
    id: 56,
    name: 'roi tag options',
    sql: [
      // Custom departments and ROI types saved for everyone (lib/quote/roiTags). Deal-only ones live on the draft.
      `CREATE TABLE roi_tag_options (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL CHECK (kind IN ('dept', 'type')),
        name TEXT NOT NULL,
        created_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE UNIQUE INDEX roi_tag_options_name ON roi_tag_options (kind, name COLLATE NOCASE)`,
    ],
  },
  {
    id: 57,
    name: 'settings types',
    sql: [
      // Settings → Types (lib/types/lists): a stored row overrides a built-in option (name, order, details, retired) or
      // adds one. Options saved from a deal for everyone land here too. Replaces roi_tag_options.
      `CREATE TABLE type_options (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        list TEXT NOT NULL,
        key TEXT NOT NULL,
        name TEXT NOT NULL,
        position REAL NOT NULL DEFAULT 0,
        active INTEGER NOT NULL DEFAULT 1,
        meta_json TEXT NOT NULL DEFAULT '{}',
        created_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (list, key)
      )`,
      `INSERT OR IGNORE INTO type_options (list, key, name, position, created_by, created_at)
        SELECT CASE kind WHEN 'dept' THEN 'departments' ELSE 'roiTypes' END,
               'c-' || lower(replace(name, ' ', '-')) || '-' || id, name, 100 + id, created_by, created_at
        FROM roi_tag_options`,
      `DROP TABLE roi_tag_options`,
    ],
  },
  {
    id: 58,
    name: 'live version edits',
    sql: [
      // Inputs that save themselves (lib/quote/liveFields) update the active version in place; each person's run of
      // edits is logged here (the version history shows it). auto_saved: a version made automatically because the
      // active one was already in front of a prospect.
      `CREATE TABLE version_edits (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        version_id INTEGER NOT NULL REFERENCES quote_versions(id),
        user_id INTEGER REFERENCES users(id),
        before_json TEXT NOT NULL,
        changes_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_version_edits_version ON version_edits(version_id)`,
      `ALTER TABLE quote_versions ADD COLUMN auto_saved INTEGER NOT NULL DEFAULT 0`,
      // A saved version stays frozen once it's in front of a prospect (sent, on a share link, or an agreement was
      // requested from it). Before then its inputs and results may take those updates; its number, deal and status
      // never move back.
      `DROP TRIGGER IF EXISTS quote_versions_frozen_update`,
      `CREATE TRIGGER quote_versions_frozen_update
        BEFORE UPDATE ON quote_versions
        WHEN OLD.status <> 'draft' AND (
          NEW.version_no IS NOT OLD.version_no OR NEW.quote_id IS NOT OLD.quote_id OR NEW.status = 'draft' OR (
            (NEW.inputs_json IS NOT OLD.inputs_json OR NEW.outputs_json IS NOT OLD.outputs_json OR
             NEW.guardrail_json IS NOT OLD.guardrail_json OR NEW.engine_version IS NOT OLD.engine_version) AND (
              OLD.status = 'sent' OR
              EXISTS (SELECT 1 FROM proposal_exports e WHERE e.quote_version_id = OLD.id) OR
              EXISTS (SELECT 1 FROM share_links l WHERE l.version_id = OLD.id AND l.revoked_at IS NULL) OR
              EXISTS (SELECT 1 FROM agreement_requests a WHERE a.version_id = OLD.id))))
        BEGIN SELECT RAISE(ABORT, 'quote version is frozen'); END`,
    ],
  },
  {
    id: 59,
    name: 'default proposal text',
    sql: [
      // The company's default proposal text (lib/proposal/defaults.ts): the draft being edited in Templates → Default
      // text (one row), and each published revision (the newest is in use; a rollback publishes an older one again).
      `CREATE TABLE proposal_defaults_draft (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        data_json TEXT NOT NULL DEFAULT '{}',
        updated_by INTEGER REFERENCES users(id),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE proposal_defaults_revs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        data_json TEXT NOT NULL,
        note TEXT,
        published_by INTEGER REFERENCES users(id),
        published_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      // The defaults revision a version's proposal was made with (null: the built-in wording, revision 0).
      `ALTER TABLE proposal_text ADD COLUMN defaults_rev INTEGER`,
    ],
  },
  {
    id: 60,
    name: 'price_line_phase',
    sql: [
      // A separate after-pilot credit: 'pilot' (the pilot units' charge for the pilot) or 'conversion' (their charge
      // when the pilot converts); null for every other line.
      `ALTER TABLE quote_version_lines ADD COLUMN phase TEXT`,
    ],
  },
  {
    id: 61,
    name: 'user_tokens',
    sql: [
      // One-time links for a user: an invite (choose a password to set up the account) or a password reset. Only a
      // sha256 of the token is kept. A link is open while not used, not cancelled and not expired; sending a new one
      // cancels the user's earlier open links of that purpose.
      `CREATE TABLE user_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id),
        purpose TEXT NOT NULL CHECK (purpose IN ('invite', 'reset')),
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        cancelled_at TEXT,
        created_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_user_tokens_user ON user_tokens(user_id, purpose)`,
      // When an invited person finished setting up their account.
      `ALTER TABLE users ADD COLUMN joined_at TEXT`,
      // Notifications about the team rather than a deal ("Jordan accepted your invite"), for the Notifications drawer.
      `CREATE TABLE team_notices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id),
        kind TEXT NOT NULL,
        about_user_id INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        read_at TEXT
      )`,
      `CREATE INDEX idx_team_notices_user ON team_notices(user_id, read_at)`,
    ],
  },
  {
    id: 62,
    name: 'agreement_outside_steps',
    sql: [
      // People Teton adds to a deal by hand (e.g. someone who emailed redlines and isn't on any link). Also the titles
      // Teton fills in for people who had none.
      `CREATE TABLE deal_contacts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        email TEXT NOT NULL,
        name TEXT,
        title TEXT,
        organization TEXT,
        added_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (deal_id, email)
      )`,
      // The audit record of an agreement step that happened by email and was logged in the app: when it happened, who
      // it came from (a copy of their name, title and email at the time), the proof, and who logged it. Write-once:
      // a correction is a new row pointing at the one it corrects. (Rows go only when the whole deal is deleted.)
      `CREATE TABLE agreement_outside_steps (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        agreement_id INTEGER NOT NULL,
        document_id INTEGER NOT NULL,
        round_id INTEGER,
        kind TEXT NOT NULL CHECK (kind IN ('sent_outside', 'redlines_received', 'acceptance_received')),
        happened_on TEXT NOT NULL,
        person_email TEXT,
        person_name TEXT,
        person_title TEXT,
        person_source TEXT,
        proof_file_id INTEGER,
        proof_name TEXT,
        confirmation TEXT,
        note TEXT,
        event_id INTEGER,
        corrects_id INTEGER,
        logged_by INTEGER REFERENCES users(id),
        logged_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_outside_steps_doc ON agreement_outside_steps(document_id)`,
      `CREATE TRIGGER agreement_outside_steps_write_once
        BEFORE UPDATE ON agreement_outside_steps
        BEGIN SELECT RAISE(ABORT, 'logged steps are write-once'); END`,
      // A logged acceptance (by email) rather than one clicked in the app.
      `ALTER TABLE agreement_documents ADD COLUMN prospect_accepted_step INTEGER`,
    ],
  },
  {
    id: 63,
    name: 'deal room templates',
    sql: [
      // A ready-made deal room: its settings (room) and cards. Uploaded files are kept as library_files rows that
      // belong to no library item; cards from the library keep their item id, so a room built from the template gets
      // the item's current file. Documents, one pagers and floor plans belong to a deal, so they're kept as slots.
      `CREATE TABLE room_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT,
        shared INTEGER NOT NULL DEFAULT 1,
        owner_id INTEGER REFERENCES users(id),
        room TEXT NOT NULL DEFAULT '{}',
        cards TEXT NOT NULL DEFAULT '[]',
        used INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        archived_at TEXT
      )`,
      // How a deal's room was started (a template, another deal's room, or blank), with its "finish setting up" list.
      `ALTER TABLE deal_rooms ADD COLUMN built_from TEXT`,
    ],
  },
  {
    id: 64,
    name: 'deal room ROI calculator',
    sql: [
      // Each person's numbers on a deal's ROI calculator ("Your numbers"): only the inputs they changed, as JSON.
      `CREATE TABLE roi_calc_numbers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        email TEXT NOT NULL,
        overrides TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (deal_id, email)
      )`,
      // A visit in which someone changed numbers: one notification each (saves within an hour join the same visit).
      `CREATE TABLE roi_calc_visits (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        email TEXT NOT NULL,
        changed INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_roi_calc_visits ON roi_calc_visits(deal_id, email, updated_at)`,
    ],
  },
  {
    id: 65,
    name: 'calculator-only links',
    sql: [
      // The link opens the ROI calculator on its own (no deal room, no proposal). Stored as a deal-room link, so
      // nothing that hides the proposal on room links has to know about it.
      `ALTER TABLE share_links ADD COLUMN calc_only INTEGER NOT NULL DEFAULT 0`,
      // The calculator was shared on this link (calculator only, now or before): it stays a card in the deal room.
      `ALTER TABLE share_links ADD COLUMN calc_shared INTEGER NOT NULL DEFAULT 0`,
      // They may change the numbers (off: they only see Teton's case).
      `ALTER TABLE share_links ADD COLUMN calc_edit INTEGER NOT NULL DEFAULT 1`,
      // People on the link may add others (calculator only).
      `ALTER TABLE share_links ADD COLUMN calc_add_people INTEGER NOT NULL DEFAULT 1`,
      // Someone a prospect added: who (their email), and whether they started from Teton's case or the adder's numbers.
      `ALTER TABLE share_link_emails ADD COLUMN added_by TEXT`,
      `ALTER TABLE share_link_emails ADD COLUMN start_from TEXT`,
    ],
  },
  {
    id: 66,
    name: 'vendor decision matrix',
    sql: [
      // The prospect team's shared setup (vendors, categories, criteria, weights, notes) as JSON, one per deal.
      `CREATE TABLE decision_matrix (
        deal_id INTEGER PRIMARY KEY REFERENCES deals(id),
        setup TEXT NOT NULL,
        updated_by TEXT,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      // Each person's own scores (criterion id → vendor id → 0–5), and what Teton sees of them: full, anon or hidden.
      `CREATE TABLE decision_matrix_scores (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        email TEXT NOT NULL,
        scores TEXT NOT NULL DEFAULT '{}',
        share TEXT NOT NULL DEFAULT 'full' CHECK (share IN ('full', 'anon', 'hidden')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (deal_id, email)
      )`,
    ],
  },
  {
    id: 67,
    name: 'decision-matrix-only links',
    sql: [
      // The link opens the vendor decision matrix on its own (stored as a deal-room link, like calculator only).
      `ALTER TABLE share_links ADD COLUMN matrix_only INTEGER NOT NULL DEFAULT 0`,
      // People on a matrix-only link may bring in teammates.
      `ALTER TABLE share_links ADD COLUMN matrix_add_people INTEGER NOT NULL DEFAULT 1`,
      // Their role, when the teammate who added them gave one (shown in the matrix).
      `ALTER TABLE share_link_emails ADD COLUMN role TEXT`,
      // When they first scored everything (the rep is told once).
      `ALTER TABLE decision_matrix_scores ADD COLUMN done_at TEXT`,
    ],
  },
  {
    id: 68,
    name: 'decision matrix: retire full scores sharing',
    sql: [
      // Teton no longer sees named scores: anyone who shared them now shares anonymized.
      `UPDATE decision_matrix_scores SET share = 'anon' WHERE share = 'full'`,
    ],
  },
  {
    id: 69,
    name: 'markets',
    sql: [
      // The markets the price book knows (lib/pricing/markets seeds them). Live: deals can be priced in it; reference:
      // its prices are kept for comparison only. Admins and RevOps switch a market to live by hand.
      `CREATE TABLE markets (
        code TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        currency TEXT NOT NULL,
        symbol TEXT NOT NULL,
        symbol_after INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'reference' CHECK (status IN ('live', 'reference')),
        sort INTEGER NOT NULL DEFAULT 0,
        live_at TEXT,
        live_by INTEGER REFERENCES users(id),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      ...MARKETS.map(
        (m, i) =>
          `INSERT OR IGNORE INTO markets (code, name, currency, symbol, symbol_after, status, sort, live_at) VALUES ('${m.code}', '${m.name.replace(/'/g, "''")}', '${m.currency}', '${m.symbol.replace(/'/g, "''")}', ${m.after ? 1 : 0}, '${m.code === 'US' ? 'live' : 'reference'}', ${i}, ${m.code === 'US' ? "datetime('now')" : 'NULL'})`,
      ),
      // Every deal is in one market; existing deals are US deals.
      `ALTER TABLE deals ADD COLUMN market TEXT NOT NULL DEFAULT 'US'`,
      // A person's home market (null: US) and which markets they can see (null: their role's default, lib/markets/access).
      `ALTER TABLE users ADD COLUMN home_market TEXT`,
      `ALTER TABLE users ADD COLUMN market_access TEXT CHECK (market_access IS NULL OR market_access IN ('home', 'chosen', 'all'))`,
      // For 'chosen': the other markets, comma-separated.
      `ALTER TABLE users ADD COLUMN market_list TEXT`,
    ],
  },
  {
    id: 70,
    name: 'market money formats',
    sql: [
      // How each market writes money (P2's format drawer edits these): thousands separator, decimal mark, decimal places.
      `ALTER TABLE markets ADD COLUMN group_sep TEXT NOT NULL DEFAULT ','`,
      `ALTER TABLE markets ADD COLUMN decimal_sep TEXT NOT NULL DEFAULT '.'`,
      `ALTER TABLE markets ADD COLUMN minor_units INTEGER NOT NULL DEFAULT 2 CHECK (minor_units IN (0, 2))`,
      // The seeded markets get their local format (nothing could edit formats before this).
      ...MARKETS.map(
        (m) =>
          `UPDATE markets SET symbol = '${m.symbol.replace(/'/g, "''")}', symbol_after = ${m.after ? 1 : 0}, group_sep = '${(m.group ?? ',').replace(/'/g, "''")}', decimal_sep = '${m.decimal ?? '.'}', minor_units = ${m.minor ?? 2} WHERE code = '${m.code}'`,
      ),
    ],
  },
  {
    id: 71,
    name: 'markets go live: rates, rounding, pilot prices, cost book per market',
    sql: [
      // Round prices to a step when shown (Switzerland: 0.05); null: no rounding.
      `ALTER TABLE markets ADD COLUMN round_to REAL`,
      `UPDATE markets SET round_to = 0.05 WHERE code = 'CH'`,
      // Hand-entered monthly rate (1 USD = rate units of the market's currency): leaders' roll-ups and a new cost book only.
      `ALTER TABLE markets ADD COLUMN usd_rate REAL`,
      `ALTER TABLE markets ADD COLUMN rate_set_at TEXT`,
      `ALTER TABLE markets ADD COLUMN rate_set_by INTEGER REFERENCES users(id)`,
      `CREATE TABLE IF NOT EXISTS market_rates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        market TEXT NOT NULL,
        rate REAL NOT NULL,
        set_by INTEGER REFERENCES users(id),
        set_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      // A pilot price per market (null: the item's pilot rule).
      `ALTER TABLE product_market_prices ADD COLUMN pilot_price REAL`,
      // One cost book per market: versions are numbered within their market.
      `CREATE TABLE cost_book_versions_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        market TEXT NOT NULL DEFAULT 'US',
        version_no INTEGER NOT NULL,
        inputs_json TEXT NOT NULL,
        note TEXT,
        published_by INTEGER REFERENCES users(id),
        published_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (market, version_no)
      )`,
      `INSERT INTO cost_book_versions_new (id, market, version_no, inputs_json, note, published_by, published_at) SELECT id, 'US', version_no, inputs_json, note, published_by, published_at FROM cost_book_versions`,
      `DROP TABLE cost_book_versions`,
      `ALTER TABLE cost_book_versions_new RENAME TO cost_book_versions`,
    ],
  },
  {
    id: 72,
    name: 'ROI defaults per market',
    sql: [
      // A market's own ROI money figures (wage, hospitalization cost, rent, …) in its currency; null: the US figures.
      `ALTER TABLE markets ADD COLUMN roi_json TEXT`,
      `ALTER TABLE markets ADD COLUMN roi_set_at TEXT`,
      `ALTER TABLE markets ADD COLUMN roi_set_by INTEGER REFERENCES users(id)`,
    ],
  },
  {
    id: 73,
    name: 'Market switcher: the last market each person looked at',
    sql: [
      // A market code, or 'ALL'; null: their home market. Stored on the user so it follows them across devices.
      `ALTER TABLE users ADD COLUMN last_market TEXT`,
    ],
  },
  {
    id: 74,
    name: 'Contracting entities',
    sql: [
      // The Teton company that signs a deal. A list (Settings → Contracting entities), a default per market and an
      // override per deal. legal_name null on the seeded one: TETON_LEGAL_NAME, as before.
      `CREATE TABLE contracting_entities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        legal_name TEXT,
        address TEXT,
        registration_no TEXT,
        tax_no TEXT,
        bank_details TEXT,
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_by INTEGER REFERENCES users(id)
      )`,
      `INSERT INTO contracting_entities (name, is_default) VALUES ('Teton', 1)`,
      // null: the default entity.
      `ALTER TABLE markets ADD COLUMN entity_id INTEGER REFERENCES contracting_entities(id)`,
      // null: the market's entity.
      `ALTER TABLE deals ADD COLUMN entity_id INTEGER REFERENCES contracting_entities(id)`,
      // What was copied in when it went out, so editing an entity later never changes what was sent or signed.
      `ALTER TABLE quote_versions ADD COLUMN entity_json TEXT`,
      `ALTER TABLE signature_requests ADD COLUMN entity_json TEXT`,
    ],
  },
  {
    id: 75,
    name: 'Commission calculator: plan rates and each rep’s numbers',
    sql: [
      // One row: the defaults RevOps sets (Settings → Commission). Null: not set yet.
      `CREATE TABLE commission_plan (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        arr_rate REAL,
        point_value REAL,
        tiers_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_by INTEGER REFERENCES users(id)
      )`,
      `INSERT INTO commission_plan (id) VALUES (1)`,
      // Per rep: their own rate and point value (null: the plan's), and this year's totals so far.
      `CREATE TABLE commission_reps (
        user_id INTEGER PRIMARY KEY REFERENCES users(id),
        arr_rate REAL,
        point_value REAL,
        ytd_arr REAL,
        ytd_points REAL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_by INTEGER REFERENCES users(id)
      )`,
    ],
  },
  {
    id: 76,
    name: 'Usage dashboard: a log of what people open',
    sql: [
      // One row per use of a page or feature (the same person, feature and deal within 10 minutes counts once).
      // area: a key from lib/usage/areas.ts. deal_id: the deal it was on, when it was on one.
      `CREATE TABLE usage_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id),
        area TEXT NOT NULL,
        deal_id INTEGER REFERENCES deals(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_usage_events_at ON usage_events(created_at)`,
      `CREATE INDEX idx_usage_events_user ON usage_events(user_id, area, created_at)`,
    ],
  },
  {
    id: 77,
    name: 'Deal rooms: the Website style (pages and sections)',
    sql: [
      // 'classic': the cards list, as before (every room so far). 'website': a page with a header, page tabs and sections.
      `ALTER TABLE deal_rooms ADD COLUMN style TEXT NOT NULL DEFAULT 'classic'`,
      // Website rooms: the page tabs ([{ id, name }]) and the header ({ title, subtitle, status: { show, stage, next, decision } }).
      `ALTER TABLE deal_rooms ADD COLUMN pages TEXT NOT NULL DEFAULT '[]'`,
      `ALTER TABLE deal_rooms ADD COLUMN site TEXT NOT NULL DEFAULT '{}'`,
      // A website room's sections, in order on their page. body: the type's own content (JSON), e.g. the cards it shows.
      `CREATE TABLE room_sections (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        page_id TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        type TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        hidden INTEGER NOT NULL DEFAULT 0,
        body TEXT NOT NULL DEFAULT '{}',
        created_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        deleted_at TEXT
      )`,
      `CREATE INDEX idx_room_sections_deal ON room_sections(deal_id, page_id, position)`,
    ],
  },
  {
    id: 78,
    name: 'Deal rooms: saved sections',
    sql: [
      // A website room's section saved with its content, to drop into any room. A copy: rooms that use it keep their
      // own, and changing a room doesn't change it. cards: the cards it shows (as room templates keep them, files in
      // the library's store); body points at them by ref. shared: 1 everyone can use it, 0 only its owner.
      `CREATE TABLE saved_sections (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL DEFAULT '{}',
        cards TEXT NOT NULL DEFAULT '[]',
        shared INTEGER NOT NULL DEFAULT 1,
        owner_id INTEGER REFERENCES users(id),
        used INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        archived_at TEXT
      )`,
    ],
  },
  {
    id: 79,
    name: 'Deal rooms: plan check-offs and who saw each section',
    sql: [
      // A mutual action plan's steps checked off (by either side: a prospect on the link, or someone at Teton). Kept
      // apart from the section's content so the rep editing the plan never undoes a prospect's check.
      `CREATE TABLE room_plan_checks (
        section_id INTEGER NOT NULL REFERENCES room_sections(id),
        step_id TEXT NOT NULL,
        deal_id INTEGER NOT NULL,
        done_by TEXT NOT NULL,
        done_email TEXT,
        user_id INTEGER REFERENCES users(id),
        done_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (section_id, step_id)
      )`,
      `CREATE INDEX idx_room_plan_checks_deal ON room_plan_checks(deal_id)`,
      // A prospect who had a website section in view (first and last time), for the editor's "Seen by".
      `CREATE TABLE room_section_views (
        section_id INTEGER NOT NULL REFERENCES room_sections(id),
        deal_id INTEGER NOT NULL,
        email TEXT NOT NULL,
        first_at TEXT NOT NULL DEFAULT (datetime('now')),
        last_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (section_id, email)
      )`,
      `CREATE INDEX idx_room_section_views_deal ON room_section_views(deal_id)`,
    ],
  },
  {
    id: 80,
    name: 'Deal rooms: the customer’s logo',
    sql: [
      // The customer's logo in a website room's header (beside Teton's). Already resized to a PNG by the browser.
      `CREATE TABLE room_logos (
        deal_id INTEGER PRIMARY KEY REFERENCES deals(id),
        data BLOB NOT NULL,
        mime TEXT NOT NULL,
        updated_by INTEGER REFERENCES users(id),
        updated_at TEXT NOT NULL
      )`,
    ],
  },
  {
    id: 81,
    name: 'Deal rooms: the prospect’s bookmarks',
    sql: [
      // A prospect's bookmark on a website section ('s') or one card in a section ('c': target is the card, section_id
      // where they saved it). Per deal and email, so it follows them across links. Taking one off keeps the row
      // (removed_at), for the rep's notification batch. mail_id / mail_at: the owner's batched email it's in.
      `CREATE TABLE room_bookmarks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        link_id INTEGER REFERENCES share_links(id),
        email TEXT NOT NULL,
        name TEXT,
        kind TEXT NOT NULL,
        target_id INTEGER NOT NULL,
        section_id INTEGER,
        team INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        removed_at TEXT,
        mail_id TEXT,
        mail_at TEXT,
        UNIQUE (deal_id, email, kind, target_id)
      )`,
      `CREATE INDEX idx_room_bookmarks_deal ON room_bookmarks(deal_id, removed_at)`,
    ],
  },
  {
    id: 82,
    name: 'Deal rooms: the room video and section notes',
    sql: [
      // The rep's video for a website room (section_id NULL: one per deal, floating in the corner), or a video or audio
      // note on one section (one per section). The file is a deal file (stored_files). settings: the room video's
      // buttons, pages and how it opens (JSON).
      `CREATE TABLE room_videos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deal_id INTEGER NOT NULL REFERENCES deals(id),
        section_id INTEGER REFERENCES room_sections(id),
        file_id INTEGER NOT NULL REFERENCES stored_files(id),
        kind TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        seconds REAL NOT NULL DEFAULT 0,
        settings TEXT NOT NULL DEFAULT '{}',
        created_by INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE UNIQUE INDEX idx_room_videos_room ON room_videos(deal_id) WHERE section_id IS NULL`,
      `CREATE UNIQUE INDEX idx_room_videos_section ON room_videos(section_id) WHERE section_id IS NOT NULL`,
      // Who played each one: how far they got (seconds, the furthest point), how often, and the buttons they tapped.
      `CREATE TABLE room_video_plays (
        video_id INTEGER NOT NULL REFERENCES room_videos(id),
        email TEXT NOT NULL,
        link_id INTEGER REFERENCES share_links(id),
        plays INTEGER NOT NULL DEFAULT 0,
        watched REAL NOT NULL DEFAULT 0,
        clicks TEXT NOT NULL DEFAULT '{}',
        first_at TEXT NOT NULL DEFAULT (datetime('now')),
        last_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (video_id, email)
      )`,
    ],
  },
  {
    id: 83,
    name: 'Video notes on proposal pages and agreement rounds; play events',
    sql: [
      // target: what a note is on when it isn't a room section: 'page:<page id>' (a proposal page; 'page:*' is the
      // whole proposal) or 'round:<agreement round id>'. internal: an agreement note for Teton only.
      `ALTER TABLE room_videos ADD COLUMN target TEXT`,
      `ALTER TABLE room_videos ADD COLUMN internal INTEGER NOT NULL DEFAULT 0`,
      `DROP INDEX idx_room_videos_room`,
      `CREATE UNIQUE INDEX idx_room_videos_room ON room_videos(deal_id) WHERE section_id IS NULL AND target IS NULL`,
      `CREATE UNIQUE INDEX idx_room_videos_target ON room_videos(deal_id, target) WHERE target IS NOT NULL`,
      // Each play and each button tap, for Activity's timeline: how far that play got, and its speed.
      `CREATE TABLE room_video_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        video_id INTEGER NOT NULL REFERENCES room_videos(id),
        email TEXT NOT NULL,
        kind TEXT NOT NULL,
        label TEXT,
        watched REAL NOT NULL DEFAULT 0,
        rate REAL NOT NULL DEFAULT 1,
        at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX idx_room_video_events ON room_video_events(video_id, email, at)`,
    ],
  },
  {
    id: 84,
    name: 'Share links: the parts ticked to share',
    sql: [
      // What the rep ticked in Share: 'proposal', 'room', 'calc' and/or 'matrix', comma-separated. NULL: a link saved
      // before ticks (it shows what its content / calc_only / matrix_only choice did).
      `ALTER TABLE share_links ADD COLUMN parts TEXT`,
    ],
  },
  {
    id: 85,
    name: 'Price book: Deal room card wording',
    sql: [
      // JSON { eyebrow, note, desc, groups: [{ head, items }] }: what a deal room's List pricing card starts with.
      `ALTER TABLE products ADD COLUMN room_card TEXT`,
    ],
  },
  {
    id: 86,
    name: 'Recordings in the library',
    sql: [
      // A video or audio note saved to the library, to put on sections, pages, rounds or the calculator in any room.
      // Its file is a library file; a room that uses it gets its own copy (the R2 object is shared). shared: the whole
      // team can use it (else only its owner).
      `CREATE TABLE library_recordings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        kind TEXT NOT NULL,
        seconds REAL NOT NULL DEFAULT 0,
        tags TEXT NOT NULL DEFAULT '[]',
        file_id INTEGER NOT NULL REFERENCES library_files(id),
        shared INTEGER NOT NULL DEFAULT 1,
        owner_id INTEGER REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      // Which library recording a room's note came from (cleared when it's re-recorded or the recording is deleted).
      `ALTER TABLE room_videos ADD COLUMN library_recording_id INTEGER`,
      `CREATE INDEX idx_room_videos_library ON room_videos(library_recording_id)`,
    ],
  },
];
