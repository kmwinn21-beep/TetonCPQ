import { describe, expect, it } from 'vitest';
import { defaultPlan, removeStage } from './implementationPlan';
import { addDefaultRoles, addRole, allocationTable, availableRoles, moveRole, normalizeResources, removeRole, resourcesChanges, setEffort, toggleStage, updateRole, type RoleDefault } from './resources';

const build = () => {
  let { resources: rs, id: don } = addRole([], 'Director of Nursing');
  rs = toggleStage(rs, don, 'implementation');
  rs = setEffort(rs, don, 'implementation', { hours: 6, note: 'Family sessions' });
  rs = toggleStage(rs, don, 'golive');
  rs = setEffort(rs, don, 'golive', { hours: 8, note: 'Co-lead training' });
  const it = addRole(rs, 'IT');
  rs = toggleStage(it.resources, it.id, 'implementation');
  rs = setEffort(rs, it.id, 'implementation', { hours: 8, note: 'Wi-Fi check' });
  return { rs, don, itId: it.id };
};

describe('resource allocation', () => {
  it('builds the roles × stages table in plan order', () => {
    const { rs } = build();
    const t = allocationTable(rs, defaultPlan());
    expect(t.stages.map((s) => s.id)).toEqual(['implementation', 'golive']);
    expect(t.rows.map((r) => [r.role, r.hours, r.total])).toEqual([
      ['Director of Nursing', { implementation: 6, golive: 8 }, 14],
      ['IT', { implementation: 8 }, 8],
    ]);
    expect(t.stageTotals).toEqual({ implementation: 14, golive: 8 });
    expect(t.total).toBe(22);
  });

  it('does not allow a role twice', () => {
    const { rs, itId } = build();
    expect(() => addRole(rs, 'director of nursing')).toThrow('already listed');
    expect(() => updateRole(rs, itId, { role: 'Director of Nursing' })).toThrow();
    expect(availableRoles(rs)).not.toContain('IT');
    expect(availableRoles(rs, itId)).toContain('IT'); // its own card can keep it
    expect(normalizeResources([...rs, { id: 'r-dup', role: 'IT', custom: false, stages: {} }])).toHaveLength(2);
  });

  it('marks typed-in roles as custom', () => {
    const r = addRole([], 'Resident Services Coordinator', true).resources;
    expect(normalizeResources(r)[0].custom).toBe(true);
  });

  it('hides stages removed from the plan, and unnamed roles', () => {
    const { rs } = build();
    const t = allocationTable(addRole(rs).resources, removeStage(defaultPlan(), 'golive'));
    expect(t.stages.map((s) => s.id)).toEqual(['implementation']);
    expect(t.rows).toHaveLength(2);
    expect(t.total).toBe(14);
  });

  it('describes changes in plain words', () => {
    const { rs, don, itId } = build();
    let b = setEffort(rs, don, 'implementation', { hours: 4 });
    b = removeRole(b, itId);
    b = addRole(b, 'Executive Director').resources;
    expect(resourcesChanges(rs, b, defaultPlan())).toEqual(['removed IT', 'Director of Nursing: Implementation 6 → 4 hrs', 'added Executive Director']);
    expect(resourcesChanges(rs, moveRole(rs, itId, -1), defaultPlan())).toEqual(['roles reordered']);
  });

  it('clamps and cleans input', () => {
    const r = normalizeResources([{ id: 'r-a', role: '  IT ', stages: { kickoff: { hours: -3, note: 'x' }, 'Bad Id': { hours: 2 } } }, 'junk']);
    expect(r).toEqual([{ id: 'r-a', role: 'IT', custom: false, stages: { kickoff: { hours: 0, note: 'x' } } }]);
    expect(normalizeResources(null)).toEqual([]);
  });

  it('keeps a role description, and says when it changed', () => {
    const r = normalizeResources([{ id: 'r-a', role: 'IT', description: '  Network   and Wi-Fi.  ', stages: {} }]);
    expect(r[0].description).toBe('Network and Wi-Fi.');
    expect(normalizeResources([{ id: 'r-a', role: 'IT', description: '   ', stages: {} }])[0]).not.toHaveProperty('description');
    expect(normalizeResources([{ id: 'r-a', role: 'IT', description: 'x'.repeat(900), stages: {} }])[0].description).toHaveLength(600);
    const plan = defaultPlan();
    expect(resourcesChanges(r, updateRole(r, 'r-a', { description: 'Network.' }), plan)).toEqual(['IT: description edited']);
    expect(allocationTable(r, plan).rows[0].description).toBe('Network and Wi-Fi.');
  });

  it('adds the default roles: missing ones with their description and hours, ones already there kept unless reset', () => {
    const plan = defaultPlan();
    const defaults: RoleDefault[] = [
      { name: 'Executive Director', builtin: true, description: 'Sponsors the rollout.', hours: { kickoff: 2, gone: 4 } },
      { name: 'IT', builtin: true, description: 'Network.', hours: { kickoff: 3 } },
      { name: 'Wellness Lead', builtin: false },
    ];
    const start = normalizeResources([
      { id: 'r-it', role: 'it', custom: false, description: 'Our own words', stages: { kickoff: { hours: 9, note: 'n' } } },
      { id: 'r-x', role: 'Regional Manager', custom: true, stages: {} },
    ]);
    const a = addDefaultRoles(start, defaults, plan);
    expect(a.added).toEqual(['Executive Director', 'Wellness Lead']);
    expect(a.reset).toEqual([]);
    expect(a.resources.map((r) => r.role)).toEqual(['it', 'Regional Manager', 'Executive Director', 'Wellness Lead']);
    expect(a.resources[0]).toEqual(start[0]);
    expect(a.resources[2]).toMatchObject({ custom: false, description: 'Sponsors the rollout.', stages: { kickoff: { hours: 2, note: '' } } });
    expect(a.resources[3]).toMatchObject({ custom: true, stages: {} });
    expect(a.resources[3]).not.toHaveProperty('description');
    // Again: nothing left to add.
    expect(addDefaultRoles(a.resources, defaults, plan).added).toEqual([]);
    // Reset puts a role back to its defaults, keeping its id and name.
    const b = addDefaultRoles(start, defaults, plan, ['IT']);
    expect(b.reset).toEqual(['it']);
    expect(b.resources[0]).toEqual({ id: 'r-it', role: 'it', custom: start[0].custom, description: 'Network.', stages: { kickoff: { hours: 3, note: '' } } });
    expect(b.resources[1]).toEqual(start[1]);
  });
});
