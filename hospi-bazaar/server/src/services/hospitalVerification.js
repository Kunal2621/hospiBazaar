'use strict';

const { z, str } = require('../utils/validation');
const { privateName } = require('./fileAccess');
const { ApiError } = require('../utils/errors');

const istDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s => {
  const d = new Date(s + 'T00:00:00Z');
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s;
}, 'Enter a valid date');
const file = z.string().refine(url => Boolean(privateName(url)), 'Upload a private document');
const evidenceSchema = z.object({
  issuing_authority: str(150),
  evidence_type: z.enum(['facility_licence', 'facility_registration', 'government_order']),
  expires_on: date.nullable().default(null),
  abdm_facility_id: z.string().regex(/^\d{12}$/).nullable().default(null),
  certificate_url: file,
  authorization_url: file.nullable().default(null),
});

const checks = [
  ['facility_name', 'Facility name matches the official record'],
  ['address', 'Facility site address matches'],
  ['registration', 'Registration number and authority match'],
  ['validity', 'Evidence is current and applies to this site'],
  ['authorized_contact', 'Procurement contact is authorized'],
];
const reviewSchema = z.object({
  checklist: z.record(z.string(), z.boolean()),
  source: z.enum(['official_registry', 'issuing_authority']),
  reference: str(500),
});

async function readEvidence(db, hospitalId) {
  const [[e]] = await db.query(
    `SELECT issuing_authority,evidence_type,DATE_FORMAT(expires_on,'%Y-%m-%d') AS expires_on,
            abdm_facility_id,certificate_url,authorization_url,submitted_by
       FROM hospital_verification_evidence WHERE hospital_id=?`, [hospitalId]
  );
  return e || null;
}

async function duplicates(db, hospitalId) {
  const [[r]] = await db.query(
    `SELECT COUNT(*) AS total FROM hospitals h
      JOIN hospitals other ON other.id<>h.id AND LOWER(TRIM(other.registration_number))=LOWER(TRIM(h.registration_number))
        AND LOWER(TRIM(other.state))=LOWER(TRIM(h.state)) WHERE h.id=?`, [hospitalId]
  );
  return Number(r.total);
}

function requireCurrentEvidence(evidence) {
  if (!evidence) throw new ApiError(422, 'Submit the facility certificate before requesting or approving verification');
  if (evidence.expires_on && evidence.expires_on < istDate()) throw new ApiError(422, 'The facility evidence has expired');
}

module.exports = { evidenceSchema, readEvidence, duplicates, requireCurrentEvidence, reviewSchema, checks };
