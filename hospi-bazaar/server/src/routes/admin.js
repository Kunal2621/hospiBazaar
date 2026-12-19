'use strict';

const crypto = require('crypto');
const express = require('express');
const { pool, withTransaction } = require('../db');
const { z, optionalStr } = require('../utils/validation');
const { ApiError, asyncHandler } = require('../utils/errors');
const { parsePagination, pageMeta } = require('../utils/pagination');
const { audit } = require('../utils/audit');
const { authenticate, requireType, requireAdminRole } = require('../middleware/auth');
const { requiredChecks, failedChecks } = require('../utils/verification');
const notify = require('../services/notify');
const realtime = require('../services/realtime');
const hospitalReview = require('../services/hospitalVerification');

const router = express.Router();
router.use(authenticate, requireType('admin'), requireAdminRole('verifier', 'support'));

const idParam = (req) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, 'Invalid id');
  return id;
};

const maskAccount = (n) => (n && n.length > 4 ? `${'*'.repeat(n.length - 4)}${n.slice(-4)}` : n);

// ------------------------------------------------------------ Suppliers

const SUPPLIER_STATUSES = ['pending', 'under_verification', 'verified', 'rejected'];
const BULK_MAX = 50;

const bulkIdsSchema = z.array(z.coerce.number().int().positive()).min(1, 'Select at least one record').max(BULK_MAX, `Select up to ${BULK_MAX} records at a time`);
const uniqueIds = (ids) => [...new Set(ids)];

// GET /api/admin/suppliers?status=pending&q=
router.get('/suppliers', asyncHandler(async (req, res) => {
  const { status } = req.query;
  if (status && !SUPPLIER_STATUSES.includes(status)) throw new ApiError(400, 'Invalid status');
  const q = String(req.query.q || '').trim().slice(0, 100);
  const { page, limit, offset } = parsePagination(req.query);
  const conds = [];
  const params = [];
  if (status) { conds.push('sv.verification_status = ?'); params.push(status); }
  if (q) {
    conds.push('(s.company_name LIKE ? OR s.gstin LIKE ? OR s.city LIKE ? OR s.state LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const [[{ total }]] = await pool.query(
    `SELECT COUNT(*) AS total FROM suppliers s JOIN supplier_verification sv ON sv.supplier_id = s.id ${where}`,
    params
  );
  const [rows] = await pool.query(
    `SELECT s.id, s.company_name, s.supplier_type, s.city, s.state, s.gstin, s.created_at,
            sv.verification_status, sv.verified_at, sv.updated_at,
            GREATEST(0, TIMESTAMPDIFF(DAY, COALESCE(sv.submitted_at,s.created_at), NOW())) AS age_days,
            (sv.verification_status IN ('pending','under_verification')
              AND COALESCE(sv.submitted_at,s.created_at) <= NOW() - INTERVAL 48 HOUR) AS review_overdue
       FROM suppliers s JOIN supplier_verification sv ON sv.supplier_id = s.id
      ${where}
      ORDER BY s.created_at DESC, s.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );
  res.json({ suppliers: rows, ...pageMeta(total, page, limit) });
}));

// POST /api/admin/suppliers/bulk  Bounded bulk start_verification or reject (verify stays per-record per §19).
router.post('/suppliers/bulk', requireAdminRole('verifier'), asyncHandler(async (req, res) => {
  const rawAction = req.body?.action;
  if (rawAction === 'verify') {
    throw new ApiError(400, 'Suppliers cannot be bulk-verified. Open each supplier to complete its required document checklist.');
  }
  const d = z.object({
    action: z.enum(['start_verification', 'reject']),
    ids: bulkIdsSchema,
    reason: z.string().trim().max(500).optional(),
  }).parse(req.body);
  if (d.action === 'reject' && (!d.reason || d.reason.length < 5)) {
    throw new ApiError(400, 'Give the suppliers a clear reason (at least 5 characters)');
  }
  const ids = uniqueIds(d.ids);
  const batchId = crypto.randomUUID();
  const outcomes = [];
  let updated = 0;
  let failed = 0;

  for (const id of ids) {
    try {
      const outcome = await withTransaction(async (conn) => {
        const [[v]] = await conn.query(
          'SELECT verification_status FROM supplier_verification WHERE supplier_id = ? FOR UPDATE',
          [id]
        );
        if (!v) return { id, status: 'failed', message: 'Supplier not found' };

        if (d.action === 'start_verification') {
          if (v.verification_status !== 'pending') {
            return { id, status: 'failed', current_status: v.verification_status, message: `Skipped because status is ${v.verification_status.replace(/_/g, ' ')}` };
          }
          const [[owner]] = await conn.query(
            `SELECT u.email, u.email_verified_at FROM supplier_users su JOIN users u ON u.id = su.user_id
              WHERE su.supplier_id = ? AND su.role = 'owner' LIMIT 1`,
            [id]
          );
          if (owner && !owner.email_verified_at) {
            return { id, status: 'failed', current_status: v.verification_status, message: 'Owner email is not verified yet' };
          }
          await conn.query(
            `UPDATE supplier_verification SET verification_status = 'under_verification', verified_by = ? WHERE supplier_id = ?`,
            [req.user.id, id]
          );
          await notify.toSupplier(conn, id, {
            event: 'supplier_verification_started',
            title: 'We have started verifying your account',
            body: 'Our team is checking your documents. We will tell you as soon as it is done.',
          });
          await audit(conn, {
            actorId: req.user.id,
            action: 'supplier.verification_started',
            entityType: 'supplier',
            entityId: id,
            oldValues: { verification_status: v.verification_status },
            newValues: { verification_status: 'under_verification', bulk: true, batch_id: batchId },
            ip: req.ip,
          });
          return { id, status: 'updated', current_status: 'under_verification', message: 'Verification started' };
        }

        if (v.verification_status !== 'under_verification') {
          return { id, status: 'failed', current_status: v.verification_status, message: `Skipped because status is ${v.verification_status.replace(/_/g, ' ')}` };
        }
        await conn.query(
          `UPDATE supplier_verification SET verification_status = 'rejected', verified_at = NULL, verified_by = ?, rejection_reason = ? WHERE supplier_id = ?`,
          [req.user.id, d.reason, id]
        );
        await conn.query(`UPDATE suppliers SET account_status = 'pending' WHERE id = ?`, [id]);
        await notify.toSupplier(conn, id, {
          event: 'supplier_rejected',
          title: 'Your supplier account needs changes',
          body: d.reason,
        });
        await audit(conn, {
          actorId: req.user.id,
          action: 'supplier.rejected',
          entityType: 'supplier',
          entityId: id,
          oldValues: { verification_status: v.verification_status },
          newValues: { verification_status: 'rejected', reason: d.reason, bulk: true, batch_id: batchId },
          ip: req.ip,
        });
        return { id, status: 'updated', current_status: 'rejected', message: 'Supplier rejected' };
      });
      outcomes.push(outcome);
      if (outcome.status === 'updated') {
        updated += 1;
        realtime.supplierVerificationChanged(id, { includePublic: d.action === 'reject', notifySupplier: true });
      } else {
        failed += 1;
      }
    } catch (err) {
      failed += 1;
      outcomes.push({ id, status: 'failed', message: err.message || 'Could not update supplier' });
    }
  }

  res.json({
    batch_id: batchId,
    action: d.action,
    summary: { requested: ids.length, updated, failed },
    outcomes,
  });
}));

// GET /api/admin/suppliers/:id -> everything the verifier needs, plus the required checklist
router.get('/suppliers/:id', asyncHandler(async (req, res) => {
  const id = idParam(req);
  const [[supplier]] = await pool.query(`SELECT * FROM suppliers WHERE id = ?`, [id]);
  if (!supplier) throw new ApiError(404, 'Supplier not found');

  const [[verification]] = await pool.query(`SELECT * FROM supplier_verification WHERE supplier_id = ?`, [id]);
  const [documents] = await pool.query(`SELECT id, document_type, file_url, valid_until, uploaded_at FROM supplier_documents WHERE supplier_id = ? ORDER BY id`, [id]);
  const [bankRows] = await pool.query(`SELECT account_holder_name, account_number, ifsc, cancelled_cheque_url FROM supplier_bank_accounts WHERE supplier_id = ?`, [id]);
  const [categories] = await pool.query(
    `SELECT c.id, c.name, c.parent_id FROM supplier_categories sc JOIN categories c ON c.id = sc.category_id WHERE sc.supplier_id = ?`,
    [id]
  );
  const [brands] = await pool.query(`SELECT b.name FROM supplier_brands sb JOIN brands b ON b.id = sb.brand_id WHERE sb.supplier_id = ?`, [id]);
  const [locations] = await pool.query(`SELECT state, city, address, contact_name, contact_phone FROM supplier_service_locations WHERE supplier_id = ?`, [id]);
  const [terms] = await pool.query(
    `SELECT tv.version, ta.accepted_at FROM terms_acceptances ta JOIN terms_versions tv ON tv.id = ta.terms_version_id WHERE ta.supplier_id = ?`,
    [id]
  );

  const [[eq]] = await pool.query(`SELECT id FROM categories WHERE slug = 'medical-equipment'`);
  const hasEquipmentCategory = categories.some((c) => eq && c.parent_id === eq.id);

  res.json({
    supplier, verification, documents, categories, brands, service_locations: locations, terms_acceptances: terms,
    bank_accounts: bankRows.map((b) => ({ ...b, account_number: maskAccount(b.account_number) })),
    required_checks: requiredChecks(supplier, { hasEquipmentCategory }),
  });
}));

// Shared state-transition helper: locks the verification row, checks the current status, applies the change.
async function transitionSupplier(req, { from, apply, action }) {
  const id = idParam(req);
  return withTransaction(async (conn) => {
    const [[v]] = await conn.query(`SELECT verification_status FROM supplier_verification WHERE supplier_id = ? FOR UPDATE`, [id]);
    if (!v) throw new ApiError(404, 'Supplier not found');
    if (!from.includes(v.verification_status)) {
      throw new ApiError(409, `Cannot do this while the supplier is ${v.verification_status.replace('_', ' ')}`);
    }
    const result = await apply(conn, id);
    await audit(conn, {
      actorId: req.user.id, action, entityType: 'supplier', entityId: id,
      oldValues: { verification_status: v.verification_status }, newValues: result.audit, ip: req.ip,
    });
    return result.response;
  });
}

// POST /api/admin/suppliers/:id/start-verification  Pending -> Under Verification
router.post('/suppliers/:id/start-verification', requireAdminRole('verifier'), asyncHandler(async (req, res) => {
    const [[owner]] = await pool.query(
    `SELECT u.email, u.email_verified_at FROM supplier_users su JOIN users u ON u.id = su.user_id
      WHERE su.supplier_id = ? AND su.role = 'owner' LIMIT 1`, [idParam(req)]);
  if (owner && !owner.email_verified_at) {
    throw new ApiError(409, `${owner.email} has not confirmed their email yet. Ask the supplier to open the link we sent, then start verification.`);
  }
  const out = await transitionSupplier(req, {
    from: ['pending'], action: 'supplier.verification_started',
    apply: async (conn, id) => {
      await conn.query(`UPDATE supplier_verification SET verification_status = 'under_verification', verified_by = ? WHERE supplier_id = ?`, [req.user.id, id]);
            await notify.toSupplier(conn, id, { event: 'supplier_verification_started', title: 'We have started verifying your account',
               body: 'Our team is checking your documents. We will tell you as soon as it is done.' });
      return { audit: { verification_status: 'under_verification' }, response: { verification_status: 'under_verification' } };
    },
  });
  realtime.supplierVerificationChanged(idParam(req), { notifySupplier: true });
  res.json(out);
}));

const verifySchema = z.object({ checklist: z.record(z.string(), z.boolean()), note: optionalStr(500) });

// POST /api/admin/suppliers/:id/verify  Under Verification -> Verified (every required check must pass)
router.post('/suppliers/:id/verify', requireAdminRole('verifier'), asyncHandler(async (req, res) => {
  const body = verifySchema.parse(req.body);
  const id = idParam(req);

  const [[supplier]] = await pool.query(`SELECT supplier_type, has_own_factory FROM suppliers WHERE id = ?`, [id]);
  if (!supplier) throw new ApiError(404, 'Supplier not found');
  const [[eq]] = await pool.query(
    `SELECT COUNT(*) AS n FROM supplier_categories sc JOIN categories c ON c.id = sc.category_id
      WHERE sc.supplier_id = ? AND c.parent_id = (SELECT id FROM categories WHERE slug = 'medical-equipment')`,
    [id]
  );
  const required = requiredChecks(supplier, { hasEquipmentCategory: eq.n > 0 });
  const failed = failedChecks(required, body.checklist);
  if (failed.length) throw new ApiError(422, 'Every required check must pass before verifying', { failed });

  const out = await transitionSupplier(req, {
    from: ['under_verification'], action: 'supplier.verified',
    apply: async (conn) => {
      await conn.query(
        `UPDATE supplier_verification SET verification_status = 'verified', checklist = ?, verified_at = NOW(),
           verified_by = ?, rejection_reason = NULL WHERE supplier_id = ?`,
        [JSON.stringify(body.checklist), req.user.id, id]
      );
      await conn.query(`UPDATE suppliers SET account_status = 'active' WHERE id = ?`, [id]);
            await notify.toSupplier(conn, id, { event: 'supplier_verified', title: 'Your supplier account is verified', body: 'You can now list products and receive RFQs and orders.' });
      await notify.toAdmins(conn, { event: 'supplier_verified', title: 'A supplier was verified', body: `Verified by ${req.user.fullName || 'an admin'}.`, entityType: 'supplier', entityId: id }, ['super_admin']);
      return { audit: { verification_status: 'verified', checklist: body.checklist }, response: { verification_status: 'verified' } };
    },
  });
  realtime.supplierVerificationChanged(id, { includePublic: true, notifySupplier: true, notifyAdmins: true });
  res.json(out);
}));

const rejectSchema = z.object({
  reason: z.string().trim().min(5, 'Give the supplier a clear reason').max(500),
  checklist: z.record(z.string(), z.boolean()).optional(),
});

// POST /api/admin/suppliers/:id/reject  Under Verification -> Rejected (reason required)
router.post('/suppliers/:id/reject', requireAdminRole('verifier'), asyncHandler(async (req, res) => {
  const body = rejectSchema.parse(req.body);
  const out = await transitionSupplier(req, {
    from: ['under_verification'], action: 'supplier.rejected',
    apply: async (conn, id) => {
      await conn.query(
        `UPDATE supplier_verification SET verification_status = 'rejected', checklist = ?, verified_at = NULL,
           verified_by = ?, rejection_reason = ? WHERE supplier_id = ?`,
        [body.checklist ? JSON.stringify(body.checklist) : null, req.user.id, body.reason, id]
      );
      await conn.query(`UPDATE suppliers SET account_status = 'pending' WHERE id = ?`, [id]);
            await notify.toSupplier(conn, id, { event: 'supplier_rejected', title: 'Your supplier account needs changes', body: body.reason });
      return { audit: { verification_status: 'rejected', reason: body.reason }, response: { verification_status: 'rejected' } };
    },
  });
  realtime.supplierVerificationChanged(idParam(req), { includePublic: true, notifySupplier: true });
  res.json(out);
}));

// ------------------------------------------------------------ Hospitals (decision 7)

const HOSPITAL_STATUSES = ['unverified', 'under_review', 'verified', 'rejected'];

router.get('/hospitals', asyncHandler(async (req, res) => {
  const { status } = req.query;
  if (status && !HOSPITAL_STATUSES.includes(status)) throw new ApiError(400, 'Invalid status');
  const q = String(req.query.q || '').trim().slice(0, 100);
  const { page, limit, offset } = parsePagination(req.query);
  const conds = [];
  const params = [];
  if (status) { conds.push('verification_status = ?'); params.push(status); }
  if (q) {
    conds.push('(hospital_name LIKE ? OR gstin LIKE ? OR city LIKE ? OR state LIKE ? OR registration_number LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM hospitals ${where}`, params);
  const [rows] = await pool.query(
    `SELECT id, hospital_name, hospital_type, city, state, gstin, registration_number, verification_status, created_at, updated_at,
            (verification_status = 'verified' AND NOT EXISTS (
              SELECT 1 FROM hospital_verification_evidence he WHERE he.hospital_id = hospitals.id
            )) AS evidence_follow_up,
            GREATEST(0, DATEDIFF(UTC_TIMESTAMP(), updated_at)) AS age_days
       FROM hospitals ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );
  res.json({ hospitals: rows, ...pageMeta(total, page, limit) });
}));

// POST /api/admin/hospitals/bulk  Bounded bulk verify or reject for under_review hospitals.
router.post('/hospitals/bulk', requireAdminRole('verifier'), asyncHandler(async (req, res) => {
  const d = z.object({
    action: z.enum(['verify', 'reject']),
    ids: bulkIdsSchema,
    reason: z.string().trim().max(500).optional(),
  }).parse(req.body);
  if (d.action === 'verify') throw new ApiError(400, 'Review each hospital’s evidence and checklist before approving');
  if (d.action === 'reject' && (!d.reason || d.reason.length < 5)) {
    throw new ApiError(400, 'Give the hospitals a clear reason (at least 5 characters)');
  }
  const ids = uniqueIds(d.ids);
  const batchId = crypto.randomUUID();
  const outcomes = [];
  let updated = 0;
  let failed = 0;

  for (const id of ids) {
    try {
      const outcome = await withTransaction(async (conn) => {
        const [[h]] = await conn.query('SELECT verification_status FROM hospitals WHERE id = ? FOR UPDATE', [id]);
        if (!h) return { id, status: 'failed', message: 'Hospital not found' };
        if (h.verification_status !== 'under_review') {
          return { id, status: 'failed', current_status: h.verification_status, message: `Skipped because status is ${h.verification_status.replace(/_/g, ' ')}` };
        }
        await conn.query(
          `UPDATE hospitals SET verification_status = 'rejected', verified_at = NULL, verified_by = ?, rejection_reason = ? WHERE id = ?`,
          [req.user.id, d.reason, id]
        );
        await notify.toHospital(conn, id, { event: 'hospital_rejected', title: 'Your hospital verification needs changes', body: d.reason });
        await audit(conn, {
          actorId: req.user.id,
          action: 'hospital.rejected',
          entityType: 'hospital',
          entityId: id,
          oldValues: { verification_status: h.verification_status },
          newValues: { verification_status: 'rejected', reason: d.reason, bulk: true, batch_id: batchId },
          ip: req.ip,
        });
        return { id, status: 'updated', current_status: 'rejected', message: 'Hospital rejected' };
      });
      outcomes.push(outcome);
      if (outcome.status === 'updated') {
        updated += 1;
        realtime.hospitalVerificationChanged(id, { notifyHospital: true, notifyAdmins: d.action === 'verify' });
      } else {
        failed += 1;
      }
    } catch (err) {
      failed += 1;
      outcomes.push({ id, status: 'failed', message: err.message || 'Could not update hospital' });
    }
  }

  res.json({
    batch_id: batchId,
    action: d.action,
    summary: { requested: ids.length, updated, failed },
    outcomes,
  });
}));

router.get('/hospitals/:id', asyncHandler(async (req, res) => {
  const id = idParam(req);
  const [[h]] = await pool.query(`SELECT * FROM hospitals WHERE id = ?`, [id]);
  if (!h) throw new ApiError(404, 'Hospital not found');
  const mayReview = ['super_admin', 'verifier'].includes(req.user.adminRole);
  const evidence = mayReview ? await hospitalReview.readEvidence(pool, id) : null;
  const [[submittedBy]] = evidence ? await pool.query(
    `SELECT u.full_name, u.email, u.email_verified_at, hu.role FROM users u
       LEFT JOIN hospital_users hu ON hu.user_id = u.id AND hu.hospital_id = ? WHERE u.id = ?`, [id, evidence.submitted_by]
  ) : [[]];
  res.json({ hospital: h, evidence, submitted_by: submittedBy || null, duplicate_count: mayReview ? await hospitalReview.duplicates(pool, id) : 0,
    required_checks: mayReview ? hospitalReview.checks.map(([key,label]) => ({ key,label })) : [] });
}));

async function transitionHospital(req, { apply, action }) {
  const id = idParam(req);
  return withTransaction(async (conn) => {
    const [[h]] = await conn.query(`SELECT verification_status FROM hospitals WHERE id = ? FOR UPDATE`, [id]);
    if (!h) throw new ApiError(404, 'Hospital not found');
    if (h.verification_status !== 'under_review') {
      throw new ApiError(409, 'The hospital has not asked for verification (status: ' + h.verification_status.replace('_', ' ') + ')');
    }
    const result = await apply(conn, id);
    await audit(conn, {
      actorId: req.user.id, action, entityType: 'hospital', entityId: id,
      oldValues: { verification_status: h.verification_status }, newValues: result, ip: req.ip,
    });
    return result;
  });
}

router.post('/hospitals/:id/verify', requireAdminRole('verifier'), asyncHandler(async (req, res) => {
  const out = await transitionHospital(req, {
    action: 'hospital.verified',
    apply: async (conn, id) => {
      const review = hospitalReview.reviewSchema.parse(req.body);
      const evidence = await hospitalReview.readEvidence(conn, id);
      hospitalReview.requireCurrentEvidence(evidence);
      const missing = hospitalReview.checks.filter(([key]) => review.checklist[key] !== true).map(([key]) => key);
      const duplicate = await hospitalReview.duplicates(conn, id);
      if (duplicate && review.checklist.duplicates_reviewed !== true) missing.push('duplicates_reviewed');
      if (missing.length) throw new ApiError(422, 'Complete the hospital verification checklist', { failed: missing });
      await conn.query(
        `UPDATE hospitals SET verification_status = 'verified', verified_at = NOW(), verified_by = ?, rejection_reason = NULL WHERE id = ?`,
        [req.user.id, id]
      );
            await notify.toHospital(conn, id, { event: 'hospital_verified', title: 'Your hospital is verified', body: 'You can now place orders.' });
      await notify.toAdmins(conn, { event: 'hospital_verified', title: 'A hospital was verified', body: `Verified by ${req.user.fullName || 'an admin'}.`, entityType: 'hospital', entityId: id }, ['super_admin']);
      return { verification_status: 'verified', checklist: review.checklist, source: review.source, reference: review.reference };
    },
  });
  realtime.hospitalVerificationChanged(idParam(req), { notifyHospital: true, notifyAdmins: true });
  res.json(out);
}));

router.post('/hospitals/:id/reject', requireAdminRole('verifier'), asyncHandler(async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(5).max(500) }).parse(req.body);
  const out = await transitionHospital(req, {
    action: 'hospital.rejected',
    apply: async (conn, id) => {
      await conn.query(
        `UPDATE hospitals SET verification_status = 'rejected', verified_at = NULL, verified_by = ?, rejection_reason = ? WHERE id = ?`,
        [req.user.id, reason, id]
      );
            await notify.toHospital(conn, id, { event: 'hospital_rejected', title: 'Your hospital verification needs changes', body: reason });
      return { verification_status: 'rejected', reason };
    },
  });
  realtime.hospitalVerificationChanged(idParam(req), { notifyHospital: true });
  res.json(out);
}));

module.exports = router;
