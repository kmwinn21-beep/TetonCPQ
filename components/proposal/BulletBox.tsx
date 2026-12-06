'use client';

/**
 * A bulleted list box on a business case page (added from the Add panel). One or two columns; with two, each column
 * has its own title. Click a bullet to edit it, Enter for a new bullet below, Backspace on an empty bullet removes
 * it, "+ Item" adds one at the end. Empty bullets and titles are left out of the printed / shared proposal.
 */
import { useEffect, useState } from 'react';
import { listHeadingKey, listItemKey, listTitleKey, newItemId, updateList, MAX_ITEMS, type BcList } from '@/lib/proposal/bcLists';
import { T, TouchTextOr, useProposalText } from './EditableText';
import { V } from './ProposalSections';
import { ViewSwitch } from './ViewSwitch';

const clean = (s: string) => s.replace(/ /g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600);

export function BulletBox({ page, box }: { page: string; box: BcList }) {
  const { editable, edits, set, setLayout } = useProposalText();
  const two = box.cols === 2;
  const [focusId, setFocusId] = useState<string | null>(null);
  useEffect(() => {
    if (!focusId) return;
    const el = document.querySelector<HTMLElement>(`[data-ls-item="${box.key}:${focusId}"]`);
    if (el) {
      el.focus();
      setFocusId(null);
    }
  }, [focusId, box]);

  const change = (f: (x: BcList) => BcList) => setLayout((l) => updateList(l, page, box.key, f));
  const addAfter = (col: 0 | 1, after: string | null) => {
    if (box.items[col].length >= MAX_ITEMS) return;
    const id = newItemId();
    change((x) => {
      const items: [string[], string[]] = [[...x.items[0]], [...x.items[1]]];
      const at = after ? items[col].indexOf(after) + 1 : items[col].length;
      items[col].splice(at, 0, id);
      return { ...x, items };
    });
    setFocusId(id);
  };
  const removeItem = (col: 0 | 1, id: string, focusPrev = false) => {
    const i = box.items[col].indexOf(id);
    set(listItemKey(box.key, id), null);
    change((x) => {
      const items: [string[], string[]] = [[...x.items[0]], [...x.items[1]]];
      items[col] = items[col].filter((y) => y !== id);
      return { ...x, items };
    });
    if (focusPrev && i > 0) setFocusId(box.items[col][i - 1]);
  };

  const cols: Array<0 | 1> = two ? [0, 1] : [0];
  const textOf = (id: string) => edits[listItemKey(box.key, id)] ?? '';
  // Shared with the prospect / printed: only bullets with text.
  if (!editable && cols.every((c) => !box.items[c].some((id) => textOf(id).trim()))) return null;

  return (
    <div className="relative group/view bc-ls">
      {editable && (
        <ViewSwitch
          position="absolute right-0 -top-1"
          label="Columns"
          options={[['1', 'Columns: 1'], ['2', '2']] as const}
          value={two ? '2' : '1'}
          onChange={(v) => change((x) => ({ ...x, cols: v === '2' ? 2 : undefined }))}
        />
      )}
      <V k={listHeadingKey(box.key)} label="List heading" block>
        <p className="bc-eyebrow bc-gray"><T k={listHeadingKey(box.key)} d="Key points" placeholder="Heading" /></p>
      </V>
      <div className={`bc-card bc-ls-box ${two ? 'bc-ls-two' : ''}`}>
        {cols.map((c) => {
          const ids = editable ? box.items[c] : box.items[c].filter((id) => textOf(id).trim());
          return (
            <div key={c} className="bc-ls-col">
              {two && (
                <p className="bc-ls-title">
                  <T k={listTitleKey(box.key, c)} d={c === 0 ? 'First list' : 'Second list'} placeholder="Column title" />
                </p>
              )}
              <ul className="bc-ls-ul">
                {ids.map((id) => (
                  <li key={id} className="group/li">
                    {editable ? (
                      <>
                        <TouchTextOr entry={{ label: 'List item', value: textOf(id), vars: {}, placeholder: 'List item', save: (next) => set(listItemKey(box.key, id), clean(next ?? '') || null) }} className="bc-ls-text">
                        <span
                          contentEditable
                          suppressContentEditableWarning
                          role="textbox"
                          aria-label="List item"
                          data-placeholder="List item"
                          data-ls-item={`${box.key}:${id}`}
                          className="proposal-editable bc-ls-text rounded-sm outline-none hover:bg-teton-pale-yellow/60 focus:bg-teton-pale-yellow/60"
                          onKeyDown={(e) => {
                            const el = e.currentTarget;
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              set(listItemKey(box.key, id), clean(el.innerText) || null);
                              addAfter(c, id);
                            } else if (e.key === 'Backspace' && !clean(el.innerText)) {
                              e.preventDefault();
                              removeItem(c, id, true);
                            } else if (e.key === 'Escape') {
                              el.innerText = textOf(id);
                              el.blur();
                            }
                          }}
                          onBlur={(e) => {
                            const next = clean(e.currentTarget.innerText);
                            if (next !== textOf(id)) set(listItemKey(box.key, id), next || null);
                          }}
                        >
                          {textOf(id)}
                        </span>
                        </TouchTextOr>
                        <button
                          type="button"
                          data-edit-ui
                          className="no-print bc-ls-rm opacity-0 group-hover/li:opacity-100 focus:opacity-100 transition-opacity"
                          aria-label="Remove item"
                          title="Remove item"
                          onClick={() => removeItem(c, id)}
                        >
                          ×
                        </button>
                      </>
                    ) : (
                      <span className="bc-ls-text">{textOf(id)}</span>
                    )}
                  </li>
                ))}
              </ul>
              {editable && (
                <button type="button" data-edit-ui className="no-print bc-ls-add" onClick={() => addAfter(c, null)}>
                  + Item
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
