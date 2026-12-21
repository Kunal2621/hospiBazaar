'use strict';

/**
 * Normalize product specifications across MySQL/MariaDB driver outputs and legacy data.
 * Always returns a plain key->string map; empty, null, array, or malformed JSON values become {}.
 */
function normalizeSpecs(raw) {
  let val = raw;
  if (val == null || val === '') return {};
  if (typeof val === 'string') {
    try {
      val = JSON.parse(val);
    } catch {
      return {};
    }
  }
  if (!val || typeof val !== 'object' || Array.isArray(val)) return {};
  const out = {};
  for (const [k, v] of Object.entries(val)) {
    const key = String(k).trim();
    if (!key) continue;
    out[key] = v == null ? '' : String(v);
  }
  return out;
}

module.exports = { normalizeSpecs };
