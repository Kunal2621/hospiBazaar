'use strict';

// Keeps phone numbers, email addresses and chat/web links out of free-text fields that suppliers and
// hospitals see before an order exists. This protects the deal flow (price lock, payment, payout) from
// moving off the platform. It catches the usual ways of writing contact details, not every trick.
const { ApiError } = require('./errors');

const MESSAGE = 'Phone numbers, email addresses and links cannot be shared here. Keep talking on Hospi Bazaar; contact details are shared once an order is placed.';

const EMAIL = /[a-z0-9._%+-]+\s*(?:@|\(\s*at\s*\)|\[\s*at\s*\])\s*[a-z0-9-]+(?:\s*(?:\.|\(\s*dot\s*\)|\[\s*dot\s*\])\s*[a-z0-9-]+)+/i;
const LINK = /(?:https?:\/\/|www\.|\b(?:wa\.me|t\.me|bit\.ly)\b|\b[a-z0-9-]{2,}\.(?:com|in|co|net|org|io|me|app)\b)/i;
const APP = /\b(?:whats\s?app|telegram|signal app|skype)\b/i;
// 10 or more digits, even when spaced out as "98 76 54 32 10", "98765-43210" or "+91 (987) 654 3210".
// Commas are not separators, so a price such as 12,50,000 is not mistaken for a phone number.
const DIGIT_RUN = /\+?\d(?:[\s.\-()]{0,2}\d){9,}/g;

function hasContact(text) {
  if (!text || typeof text !== 'string') return false;
  if (EMAIL.test(text) || LINK.test(text) || APP.test(text)) return true;
  const runs = text.match(DIGIT_RUN) || [];
  return runs.some((r) => r.replace(/\D/g, '').length >= 10);
}

/** Throws a 400 when any of the given values (strings, or null/undefined) contains contact details. */
function assertNoContact(...texts) {
  if (texts.some(hasContact)) throw new ApiError(400, MESSAGE);
}

module.exports = { hasContact, assertNoContact, MESSAGE };