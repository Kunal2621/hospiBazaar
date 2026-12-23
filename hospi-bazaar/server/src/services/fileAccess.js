'use strict';

// Who may open a private file, and how private files get attached to records.
const { pool } = require('../db');
const { ApiError } = require('../utils/errors');

const PRIVATE_REF = /^\/files\/([a-f0-9]{32}\.(?:[a-z]+|mp4))$/;
const privateName = (url) => PRIVATE_REF.exec(url || '')?.[1] || null;

/**
 * Private files attached to a record must be the caller's own upload. A file uploaded during sign-up
 * has no owner yet, so the new account claims it. Pass a transaction connection or the pool.
 */
async function attachPrivate(db, urls, userId) {
  for (const url of new Set(urls.filter(Boolean))) {
    const name = privateName(url);
    if (!name) continue;
    const [claimed] = await db.query(
      `UPDATE uploaded_files SET uploaded_by = ? WHERE stored_name = ? AND visibility = 'private' AND uploaded_by IS NULL`, [userId, name]);
    if (claimed.affectedRows) continue;
    const [[f]] = await db.query(`SELECT uploaded_by FROM uploaded_files WHERE stored_name = ? AND visibility = 'private'`, [name]);
    if (!f || Number(f.uploaded_by) !== Number(userId)) throw new ApiError(400, 'One of the uploaded files cannot be used. Upload it again.');
  }
}

/** file: a row of uploaded_files. user: the signed-in user's context. */
async function canView(user, file) {
  if (file.visibility === 'public') return true;
  const url = `/files/${file.stored_name}`;
  if (file.hospital_evidence_for) {
    if (user.type === 'admin') return ['super_admin', 'verifier'].includes(user.adminRole);
    return user.type === 'hospital_user' && ['hospital_admin', 'purchase_manager'].includes(user.hospitalRole)
      && Number(file.hospital_evidence_for) === Number(user.hospitalId);
  }
  if (file.service_media_for) {
    const [[ticket]] = await pool.query(
      `SELECT sr.hospital_id, sr.supplier_id FROM service_request_media m
        JOIN service_requests sr ON sr.id = m.service_request_id WHERE m.stored_name = ?`, [file.stored_name]);
    if (!ticket) return user.type === 'hospital_user' && Number(user.id) === Number(file.uploaded_by)
      && Number(user.hospitalId) === Number(file.service_media_for);
    if (user.type === 'admin') return ticket.supplier_id ? true : ['super_admin', 'support'].includes(user.adminRole);
    if (user.type === 'hospital_user') return Number(user.hospitalId) === Number(ticket.hospital_id);
    return user.type === 'supplier_user' && ticket.supplier_id != null && Number(user.supplierId) === Number(ticket.supplier_id);
  }
  const [[equipmentTicket]] = await pool.query(
    'SELECT hospital_id FROM service_requests WHERE equipment_photo_name = ?', [file.stored_name]);
  if (equipmentTicket) {
    if (user.type === 'admin') return ['super_admin', 'support'].includes(user.adminRole);
    return user.type === 'hospital_user' && Number(user.hospitalId) === Number(equipmentTicket.hospital_id);
  }
  const [[orderEvidence]] = await pool.query(
    `SELECT o.hospital_id, o.supplier_id, 'dispatch' AS evidence_type
       FROM deliveries d JOIN orders o ON o.id = d.order_id WHERE d.dispatch_evidence_url = ?
     UNION ALL
     SELECT o.hospital_id, o.supplier_id, 'quality' AS evidence_type
       FROM order_disputes d JOIN orders o ON o.id = d.order_id WHERE d.quality_evidence_url = ? LIMIT 1`, [url, url]);
  if (orderEvidence) {
    if (user.type === 'admin') return ['super_admin', 'support'].includes(user.adminRole);
    if (orderEvidence.evidence_type === 'dispatch' && user.type === 'supplier_user') {
      return Number(user.supplierId) === Number(orderEvidence.supplier_id);
    }
    return orderEvidence.evidence_type === 'quality' && user.type === 'hospital_user'
      && Number(user.hospitalId) === Number(orderEvidence.hospital_id);
  }
  if (user.type === 'admin') return true;
  if (Number(file.uploaded_by) === Number(user.id)) return true;
  if (user.type === 'supplier_user' && user.supplierId) {
    const [rows] = await pool.query(
      `SELECT 1 FROM supplier_documents WHERE supplier_id = ? AND file_url = ?
       UNION ALL SELECT 1 FROM supplier_bank_accounts WHERE supplier_id = ? AND cancelled_cheque_url = ?
       UNION ALL SELECT 1 FROM orders WHERE supplier_id = ? AND supplier_invoice_url = ? LIMIT 1`,
      [user.supplierId, url, user.supplierId, url, user.supplierId, url]);
    return rows.length > 0;
  }
  if (user.type === 'hospital_user' && user.hospitalId) {
    const [rows] = await pool.query(`SELECT 1 FROM orders WHERE hospital_id = ? AND supplier_invoice_url = ? LIMIT 1`, [user.hospitalId, url]);
    return rows.length > 0;
  }
  return false;
}

module.exports = { attachPrivate, canView, privateName };
