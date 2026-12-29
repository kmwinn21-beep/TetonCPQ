import { describe, expect, it } from 'vitest';


describe('note button text', () => {
  it('uses what the rep wrote, else "<first name>’s walkthrough"', async () => {
    const { noteButton, walkthroughOf } = await import('./roomVideo');
    expect(noteButton({ title: '  How the pilot pays for itself ', by: { name: 'Dana Lee', photoUrl: null } })).toBe('How the pilot pays for itself');
    expect(noteButton({ title: '', by: { name: 'Dana Lee', photoUrl: null } })).toBe('Dana’s walkthrough');
    expect(walkthroughOf(null)).toBe('A walkthrough');
  });
});
