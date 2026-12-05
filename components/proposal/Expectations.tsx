'use client';

/**
 * Business case elements:
 * - "What to expect, and when": the milestones after go-live (3 / 6 / 12 months) against four kinds of result, as a
 *   table whose rows and milestone columns can be removed, with a Full / Condensed switch.
 * - "ROI component key": what each source of value means, with the same Impacts pills as the Sources of value table
 *   (added and removed in either place) behind a switch.
 * Both are sections: they move and are removed like any other, and can be copied onto any page (a copy has its own
 * wording, and its own switches).
 */
import { T, useKeyScope, useProposalText } from './EditableText';
import { RTable, RTbody } from './ProposalSections';
import { ViewSwitch } from './ViewSwitch';
import { ImpactsCell } from './Impacts';
import { scopeToken, type ProposalLayout } from '@/lib/proposal/layout';
import { scoped } from '@/lib/proposal/bcCopies';
import { impactsFor } from '@/lib/proposal/impacts';

type PlaceList = 'bcExpectCondensed' | 'bcExpectExpanded' | 'bcKeyPills';

/** Whether a per-place switch is on here (the section's own page, or this copy of it). */
export function usePlaceOn(list: PlaceList): boolean {
  const { layout } = useProposalText();
  const tok = scopeToken(useKeyScope());
  return (layout[list] ?? []).includes(tok);
}

/** A two-way switch kept per place, for a section's controls bar. */
export function PlaceSwitch({ list, label, off, on }: { list: PlaceList; label: string; off: string; on: string }) {
  const { layout, setLayout } = useProposalText();
  const tok = scopeToken(useKeyScope());
  const isOn = (layout[list] ?? []).includes(tok);
  return (
    <ViewSwitch
      field={list}
      position="relative mx-0.5"
      hover="!opacity-100"
      label={label}
      options={[['off', off], ['on', on]] as const}
      value={isOn ? 'on' : 'off'}
      onChange={(v) =>
        setLayout((l: ProposalLayout) => {
          const cur = (l[list] ?? []).filter((x) => x !== tok);
          const next = v === 'on' ? [...cur, tok] : cur;
          return { ...l, [list]: next.length ? next : undefined };
        })
      }
    />
  );
}

// ---------- What to expect ----------

/** The table's size here: Condensed, Full (default) or Expanded (fills most of a page). Kept per place. */
export function ExpectSizeSwitch() {
  const { layout, setLayout } = useProposalText();
  const tok = scopeToken(useKeyScope());
  const value = (layout.bcExpectExpanded ?? []).includes(tok) ? 'expanded' : (layout.bcExpectCondensed ?? []).includes(tok) ? 'condensed' : 'full';
  const put = (l: ProposalLayout, list: 'bcExpectCondensed' | 'bcExpectExpanded', on: boolean) => {
    const next = [...(l[list] ?? []).filter((x) => x !== tok), ...(on ? [tok] : [])];
    return next.length ? next : undefined;
  };
  return (
    <ViewSwitch
      field="bcExpectCondensed"
      position="relative mx-0.5"
      hover="!opacity-100"
      label="Table"
      options={[['condensed', 'Condensed'], ['full', 'Full'], ['expanded', 'Expanded']] as const}
      value={value}
      onChange={(v) => setLayout((l: ProposalLayout) => ({ ...l, bcExpectCondensed: put(l, 'bcExpectCondensed', v === 'condensed'), bcExpectExpanded: put(l, 'bcExpectExpanded', v === 'expanded') }))}
    />
  );
}

const Svg = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const ICONS = {
  q: (
    <Svg>
      <circle cx="8" cy="5" r="2.6" />
      <path d="M3 14c.6-3 2.6-4.5 5-4.5s4.4 1.5 5 4.5" />
    </Svg>
  ),
  f: (
    <Svg>
      <path d="M2 4l4.5 4.5 3-3L14 10" />
      <path d="M10 10h4V6" />
    </Svg>
  ),
  s: (
    <Svg>
      <path d="M2.5 7.5L8 3l5.5 4.5V14h-11z" />
      <path d="M6.5 14v-4h3v4" />
    </Svg>
  ),
  c: (
    <Svg>
      <path d="M3 13V8M8 13V4M13 13V6" />
    </Svg>
  ),
};

/** Rows: key, heading, and each milestone's points (wording keys bc.we.<row>.<milestone>.<n>). */
export const EXPECT_ROWS: Array<{ k: 'q' | 'f' | 's' | 'c'; title: string; note: string; cells: [string[], string[], string[]] }> = [
  {
    k: 'q',
    title: 'Qualitative indicators',
    note: 'Staff, families, leadership',
    cells: [
      ['Staff adoption and time reallocation', 'Health insights used in care plans', 'Employee satisfaction'],
      ['NPS improvement with families', 'Consistent delivery across expanded scope'],
      ['Portfolio-wide insights used by corporate leadership'],
    ],
  },
  {
    k: 'f',
    title: 'Reduced falls & move-outs',
    note: 'Falls, hospitalizations, discharges',
    cells: [
      ['Initial fall reduction visible (30%+)', '80%+ faster reaction times'],
      ['50%+ fall reduction', '90%+ faster reaction times'],
      ['Fewer move-outs and longer length of stay across the larger scope'],
    ],
  },
  {
    k: 's',
    title: 'Sales benefit',
    note: 'Move-in impact',
    cells: [['Sales team trained, marketing collateral in use', 'Teton cited as a move-in contributor'], ['Move-in attribution tracked across more communities'], ['Occupancy impact measurable across the larger portfolio']],
  },
  {
    k: 'c',
    title: 'Accurate care revenue',
    note: 'Care revenue recapture',
    cells: [['Assessment gaps identified', 'Care reassessment workflow active'], ['Smaller gap between observed and documented care'], ['Measurable impact on care revenue vs. other communities']],
  },
];

const MILESTONES = [
  { k: 'm1', months: 3, t: '3 months', s: 'Early ROI case', line: 'First check-in against your baseline' },
  { k: 'm2', months: 6, t: '6 months', s: 'Clearer ROI, increased scope', line: 'Trends hold; plan the next communities' },
  { k: 'm3', months: 12, t: '12 months', s: 'Strong ROI across expanded scope', line: 'A full year of results across the portfolio' },
] as const;

const monthYear = (iso: string, add: number) => {
  const m = /^(\d{4})-(\d{2})/.exec(iso);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1 + add, 1));
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
};

/** A month from the deal's go-live (a component, so the column keeps its name when the date moves). */
function Month({ iso, add }: { iso: string; add: number }) {
  return <>{monthYear(iso, add)}</>;
}

/**
 * A milestone cell's bullet points. A point whose wording was deleted is left out (so the row gets shorter); while
 * editing, "+ Add back" on the cell (on hover) puts the first one back with its standard wording.
 */
function Points({ keys, defaults }: { keys: string[]; defaults: string[] }) {
  const { editable, edits, set } = useProposalText();
  const scope = useKeyScope();
  const pts = keys.map((k, n) => {
    const own = scope ? scoped(scope, k) : k;
    const text = edits[own] ?? (scope ? edits[k] ?? defaults[n] : defaults[n]);
    return { k, own, d: defaults[n], empty: !text.trim() };
  });
  const gone = pts.filter((p) => p.empty);
  return (
    <>
      <ul>
        {pts.filter((p) => !p.empty).map((p) => (
          <li key={p.k}><T k={p.k} d={p.d} /></li>
        ))}
      </ul>
      {editable && gone.length > 0 && (
        <button type="button" data-edit-ui className="bc-we-add no-print" title="Put a deleted point back" onClick={() => set(gone[0].own, null)}>
          + Add back{gone.length > 1 ? ` (${gone.length})` : ''}
        </button>
      )}
    </>
  );
}

/**
 * The milestones table. `goLive` (YYYY-MM-DD) puts a month under each milestone; `rows` says which rows the deal
 * has (a row whose ROI components are all switched off isn't shown).
 */
export function ExpectTable({ goLive, rows }: { goLive: string | null; rows: Record<'q' | 'f' | 's' | 'c', boolean> }) {
  const expanded = usePlaceOn('bcExpectExpanded');
  const condensed = usePlaceOn('bcExpectCondensed') && !expanded;
  return (
    <div className={`bc-we${condensed ? ' bc-we-c' : ''}${expanded ? ' bc-we-x' : ''}`}>
      <div className="bc-tbl bc-we-tbl">
        <RTable>
          <thead>
            <tr>
              <th className="bc-we-go">
                <T k="bc.we.go" d="Go-live" />
                {goLive && <b><Month iso={goLive} add={0} /></b>}
                {expanded && <span className="bc-we-gonote"><T k="bc.we.go.note" d="Milestones count from each community’s go-live." /></span>}
              </th>
              {MILESTONES.map((m) => (
                <th key={m.k} className={`bc-we-ms bc-we-${m.k}`}>
                  <div className="bc-we-msin">
                    <b><T k={`bc.we.${m.k}`} d={m.t} /></b>
                    {goLive && <em><Month iso={goLive} add={m.months} /></em>}
                    <span className="bc-we-sub"><T k={`bc.we.${m.k}.sub`} d={m.s} /></span>
                    {expanded && <span className="bc-we-line"><T k={`bc.we.${m.k}.line`} d={m.line} /></span>}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <RTbody id="expect" name="What to expect">
            {EXPECT_ROWS.filter((r) => rows[r.k]).map((r) => (
              <tr key={r.k} className={`bc-we-r bc-we-r-${r.k}`}>
                <td>
                  <div className="bc-we-k">
                    <i>{ICONS[r.k]}</i>
                    <span>
                      <b><T k={`bc.we.${r.k}`} d={r.title} /></b>
                      {expanded && <small><T k={`bc.we.${r.k}.note`} d={r.note} /></small>}
                    </span>
                  </div>
                </td>
                {r.cells.map((pts, ci) => (
                  <td key={ci} className={ci === 2 ? 'bc-we-last' : undefined}>
                    <Points keys={pts.map((_, n) => `bc.we.${r.k}.${MILESTONES[ci].k}.${n + 1}`)} defaults={pts} />
                  </td>
                ))}
              </tr>
            ))}
          </RTbody>
        </RTable>
      </div>
    </div>
  );
}

// ---------- ROI component key ----------

/** What each source of value means (the Sources of value rows' keys), and its dot color. */
export const KEY_TEXT: Record<string, { d: string; color: string }> = {
  'roi.benefit.care': { d: 'Identifying & correcting residents who are receiving care/services outside of their assessed LOC, earlier.', color: '#2F6FD0' },
  'roi.benefit.los': { d: 'Preventing & reacting quicker to falls, resulting in fewer hospitalizations and increased Length of Stay.', color: '#23794A' },
  'roi.benefit.falls': { d: 'Fewer falls with injury, resulting in fewer ER visits and lower risk and litigation costs.', color: '#0E8A8A' },
  'roi.benefit.staffing': { d: 'Increased staff efficiency resulting in lower staffing ratios, without sacrificing quality of care.', color: '#C27A12' },
  'roi.benefit.moveIn': { d: 'Move-ins attributed to Teton’s community presence, above the standard baseline.', color: '#7B4FE0' },
  'roi.benefit.tech': { d: 'Eliminating costs associated with existing fall detection tech (fall mats, door sensors, etc.)', color: '#6E737B' },
};

/**
 * The key: one row per source of value the deal has (named as on the Sources of value table). With the pills switch
 * on, each row shows that source's Impacts pills, the same ones the table shows, and adds or removes them there too.
 */
export function RoiKey({ rows }: { rows: Array<{ key: string; label: string }> }) {
  const { editable, layout, setLayout } = useProposalText();
  const pills = usePlaceOn('bcKeyPills');
  return (
    <div className={`bc-rk${pills ? ' bc-rk-p' : ''}`}>
      <p className="bc-rk-h"><T k="bc.rk.title" d="ROI component explanations" /></p>
      <RTable>
        <RTbody id="roikey" name="ROI component key" reorder>
          {rows.map((b) => (
            <tr key={b.key}>
              <td className="bc-rk-n">
                <i style={{ background: KEY_TEXT[b.key]?.color ?? '#6E737B' }} aria-hidden="true" />
                <b><T k={`bc.${b.key}.label`} d={b.label} /></b>
              </td>
              <td className="bc-rk-d"><T k={`bc.rk.${b.key}`} d={KEY_TEXT[b.key]?.d ?? ''} /></td>
              {pills && (
                <td className="bc-rk-i">
                  <ImpactsCell
                    items={impactsFor(layout.bcImpacts, b.key)}
                    chip={false}
                    onChange={editable ? (next) => setLayout((l) => ({ ...l, bcImpacts: { ...(l.bcImpacts ?? {}), [b.key]: next } })) : undefined}
                  />
                </td>
              )}
            </tr>
          ))}
        </RTbody>
      </RTable>
    </div>
  );
}
