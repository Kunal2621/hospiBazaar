'use strict';

const express = require('express');
const { pool, withTransaction } = require('../db');
const { ApiError, asyncHandler } = require('../utils/errors');
const { audit } = require('../utils/audit');
const notify = require('../services/notify');
const realtime = require('../services/realtime');
const { authenticate, requireHospitalRole } = require('../middleware/auth');
const { privateName } = require('../services/fileAccess');
const { evidenceSchema, readEvidence, requireCurrentEvidence } = require('../services/hospitalVerification');

const router = express.Router();
router.use(authenticate);

// GET /api/hospitals/me -> hospital profile and verification state
router.get('/me', requireHospitalRole(), asyncHandler(async (req, res) => {
  const [[hospital]] = await pool.query(
    `SELECT id, hospital_name, hospital_type, registration_number, registered_address, city, state, pincode, phone,
            email, website, contact_person_name, contact_person_designation, contact_person_mobile,
            contact_person_email, gstin, pan, account_status, verification_status, verified_at, rejection_reason
       FROM hospitals WHERE id = ?`,
    [req.user.hospitalId]
  );
  const canManage = ['hospital_admin', 'purchase_manager'].includes(req.user.hospitalRole);
  const evidence = canManage ? await readEvidence(pool, hospital.id) : null;
  res.json({ hospital, role: req.user.hospitalRole, evidence });
}));

router.put('/me/verification-evidence', requireHospitalRole('hospital_admin','purchase_manager'), asyncHandler(async (req, res) => {
  const d = evidenceSchema.parse(req.body);
  requireCurrentEvidence(d);
  const id = req.user.hospitalId;
  await withTransaction(async conn => {
    const [[h]] = await conn.query('SELECT hospital_type,verification_status FROM hospitals WHERE id=? FOR UPDATE', [id]);
    if (!['unverified', 'rejected'].includes(h?.verification_status)) throw new ApiError(409, 'Verification evidence cannot change in this status');
    if (d.evidence_type === 'government_order' && h.hospital_type !== 'government') throw new ApiError(422, 'A government establishment order is only for government facilities');
    for (const url of [d.certificate_url, d.authorization_url].filter(Boolean)) {
      const [[file]] = await conn.query("SELECT hospital_evidence_for FROM uploaded_files WHERE stored_name=? AND visibility='private' FOR UPDATE", [privateName(url)]);
      if (Number(file?.hospital_evidence_for) !== Number(id)) throw new ApiError(422, 'Upload a private verification document for your facility');
    }
    await conn.query(
      `INSERT INTO hospital_verification_evidence
        (hospital_id,submitted_by,issuing_authority,evidence_type,expires_on,abdm_facility_id,certificate_url,authorization_url)
        VALUES (?,?,?,?,?,?,?,?) AS incoming
        ON DUPLICATE KEY UPDATE submitted_by=incoming.submitted_by, issuing_authority=incoming.issuing_authority,
          evidence_type=incoming.evidence_type, expires_on=incoming.expires_on, abdm_facility_id=incoming.abdm_facility_id,
          certificate_url=incoming.certificate_url, authorization_url=incoming.authorization_url`,
      [id, req.user.id, d.issuing_authority, d.evidence_type, d.expires_on, d.abdm_facility_id, d.certificate_url, d.authorization_url]
    );
    await audit(conn, { actorId: req.user.id, action: 'hospital.evidence_updated', entityType: 'hospital', entityId: id, ip: req.ip });
  });
  realtime.hospitalVerificationChanged(id);
  res.json({ saved: true });
}));

// POST /api/hospitals/me/request-verification -> unverified/rejected -> under_review (decision 7)
router.post('/me/request-verification', requireHospitalRole('hospital_admin', 'purchase_manager'), asyncHandler(async (req, res) => {
    if (!req.user.emailVerified) throw new ApiError(409, 'Verify your email first. Use the link we sent when you registered, or ask for a new one from the banner at the top of the page.');
  const id = req.user.hospitalId;
  await withTransaction(async (conn) => {
    const [[h]] = await conn.query(`SELECT verification_status FROM hospitals WHERE id = ? FOR UPDATE`, [id]);
    if (!['unverified', 'rejected'].includes(h.verification_status)) {
      throw new ApiError(409, `Verification is already ${h.verification_status.replace('_', ' ')}`);
    }
    requireCurrentEvidence(await readEvidence(conn, id));
    await conn.query('UPDATE hospital_verification_evidence SET submitted_by = ? WHERE hospital_id = ?', [req.user.id, id]);
    await conn.query(`UPDATE hospitals SET verification_status = 'under_review', rejection_reason = NULL WHERE id = ?`, [id]);
    await audit(conn, {
      actorId: req.user.id, action: 'hospital.verification_requested', entityType: 'hospital', entityId: id,
      oldValues: { verification_status: h.verification_status }, newValues: { verification_status: 'under_review' }, ip: req.ip,
    });
        const [[hn]] = await conn.query(`SELECT hospital_name FROM hospitals WHERE id = ?`, [id]);
    await notify.toAdmins(conn, { event: 'hospital_verification_requested', title: `${hn.hospital_name} asked for verification`, 
      body: 'Open Hospitals to review and verify before its first order.', entityType: 'hospital', entityId: id }, ['super_admin', 'verifier']);
  });
  realtime.hospitalVerificationChanged(id, { notifyAdmins: true });
  res.json({ verification_status: 'under_review' });
}));

module.exports = router;
