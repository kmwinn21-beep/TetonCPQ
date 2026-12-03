/**
 * The Settings → Types lists held in memory: built-ins until the stored lists arrive. No React here, so server code
 * and non-React code (PDF builders, labels) can read typesNow(); hooks are in ./client.
 */
import { defaultTypes, type TypesSnapshot } from './lists';

let snap: TypesSnapshot = defaultTypes();
const listeners = new Set<() => void>();

export const subscribeTypes = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export function setTypes(t: TypesSnapshot) {
  snap = t;
  listeners.forEach((l) => l());
}
export const typesNow = () => snap;
