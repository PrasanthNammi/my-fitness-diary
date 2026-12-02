// Anonymous feature counts for Grafana (database/feature-usage.sql): only "this was used once" goes to the server,
// never who, what was said or eaten, or any detail. Fire and forget: offline, signed out or an older database just
// means it isn't counted.
import { client } from '../adapters/engine';

export type Feature = 'ai_chat' | 'ai_photo' | 'indian_dish' | 'run_added';

export function noteFeature(feature: Feature): void {
  try {
    const c = client();
    if (!c?.rpc) return;
    void Promise.resolve(c.rpc('mfd_note_feature', { feature })).catch(() => undefined);
  } catch { /* not counted */ }
}
