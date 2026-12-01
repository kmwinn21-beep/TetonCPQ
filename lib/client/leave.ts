/**
 * Leaving on purpose: after a save that moves to another page (e.g. the new version), the "unsaved changes" guards
 * must not ask the browser to confirm. Call leaveOnPurpose() just before navigating; guards check leavingOnPurpose().
 */
let onPurpose = false;
export function leaveOnPurpose() {
  onPurpose = true;
  // A navigation that doesn't happen (blocked, or same page) shouldn't leave the guards off for good.
  setTimeout(() => (onPurpose = false), 5000);
}
export const leavingOnPurpose = () => onPurpose;
