// The phone may clear a web view's localStorage when it runs low on space. Coins can be bought, so every
// save is mirrored to native storage (UserDefaults / SharedPreferences) and brought back if it is gone.
import { Preferences } from '@capacitor/preferences';
const KEY = 'save', PREFIX = 'sf_';

export function snapshot(storage) {
  const all = {};
  for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k.startsWith(PREFIX)) all[k] = storage.getItem(k); }
  return all;
}
export async function restore(storage, prefs = Preferences) {
  if (storage.getItem('sf_level') !== null) return false;
  const { value } = await prefs.get({ key: KEY });
  if (!value || storage.getItem('sf_level') !== null) return false; // nothing kept, or the game already started
  for (const [k, v] of Object.entries(JSON.parse(value))) if (k.startsWith(PREFIX) && typeof v === 'string') storage.setItem(k, v);
  return true;
}
export function createBackup(storage, prefs = Preferences) {
  let timer = 0;
  const now = () => { clearTimeout(timer); timer = 0; return prefs.set({ key: KEY, value: JSON.stringify(snapshot(storage)) }).catch(() => {}); };
  return { now, soon() { if (!timer) timer = setTimeout(now, 1000); } };
}
