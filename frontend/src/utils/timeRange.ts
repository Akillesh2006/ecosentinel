import type { TimeRangePreset } from '../types';

/**
 * Derive ISO-8601 UTC `{ from, to }` query parameters for rolling window presets.
 * Returns `{}` for `'24h'` so default rolling 24-hour queries preserve backend defaults.
 */
export function buildRangeIso(preset: TimeRangePreset, nowMs: number): { from?: string; to?: string } {
  if (preset === '24h') return {};
  const hours = preset === '7d' ? 24 * 7 : 24 * 30;
  const to = new Date(nowMs);
  const from = new Date(nowMs - hours * 3600 * 1000);
  return { from: from.toISOString(), to: to.toISOString() };
}
