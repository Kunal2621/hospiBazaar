#!/usr/bin/env node
'use strict';

// Post-restore verifier for HospiBazaar MySQL 8.4 + uploaded documents backups.
// Checks table counts vs manifest, pending migrations, relational integrity, monetary invariants,
// uploaded document hashes, and jobs/config prerequisites in explicit UTC.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');

function arg(name, def = '') {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : def;
}

const manifestPath = arg('manifest');
const host = arg('host', '127.0.0.1');
const port = Number(arg('port', '3306'));
const user = arg('user', 'root');
const password = process.env.MYSQL_PWD || '';
const database = arg('db');
const uploadsDir = arg('uploads');
const outFile = arg('out');

if (!manifestPath || !database || !uploadsDir) {
  console.error('Usage: node verify.js --manifest=... --host=... --port=... --user=... --db=... --uploads=... [--out=...]');
  process.exit(1);
}

const migrationsDir = path.resolve(__dirname, '..', '..', '..', 'db', 'migrations');

const sha256File = (filePath) => new Promise((resolve, reject) => {
  const h = crypto.createHash('sha256');
  const s = fs.createReadStream(filePath);
  s.on('data', (chunk) => h.update(chunk));
  s.on('end', () => resolve(h.digest('hex')));
  s.on('error', reject);
});

async function walkFiles(root) {
  const out = [];
  async function walk(dir) {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full);
      else if (e.isFile()) out.push(path.relative(root, full).replace(/\\/g, '/'));
    }
  }
  await walk(root);
  return out.sort();
}

async function main() {
  const startedAt = Date.now();
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, ''));

  const conn = await mysql.createConnection({
    host, port, user, password, database,
    decimalNumbers: true,
    timezone: 'Z',
  });

  const checks = [];
  const fail = (category, name, detail) => checks.push({ category, name, ok: false, detail });
  const pass = (category, name, detail = 'ok') => checks.push({ category, name, ok: true, detail });

  try {
    await conn.query("SET time_zone = '+00:00'");
    const [[meta]] = await conn.query('SELECT VERSION() AS version, @@session.time_zone AS session_tz, @@global.time_zone AS global_tz');

    // 1. Table inventory & exact row counts vs backup manifest
    const [tblRows] = await conn.query(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'
        ORDER BY table_name`
    );
    const actualTables = tblRows.map((r) => r.TABLE_NAME || r.table_name);
    const expectedCounts = manifest.table_counts || {};
    const expectedTables = Object.keys(expectedCounts).sort();

    if (JSON.stringify(actualTables) !== JSON.stringify(expectedTables)) {
      fail('schema', 'table_inventory', { expected: expectedTables.length, actual: actualTables.length });
    } else {
      pass('schema', 'table_inventory', `${actualTables.length} tables match manifest`);
    }

    const actualCounts = {};
    for (const t of actualTables) {
      const [[r]] = await conn.query(`SELECT COUNT(*) AS n FROM \`${t}\``);
      actualCounts[t] = Number(r.n);
      if (Object.prototype.hasOwnProperty.call(expectedCounts, t) && Number(expectedCounts[t]) !== actualCounts[t]) {
        fail('counts', `table_count:${t}`, { expected: Number(expectedCounts[t]), actual: actualCounts[t] });
      }
    }
    if (!checks.some((c) => !c.ok && c.category === 'counts')) {
      pass('counts', 'all_table_counts_match', `${actualTables.length} tables verified`);
    }

    // 2. Migration ledger check
    const diskMigrations = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
    const [appliedRows] = await conn.query('SELECT filename FROM schema_migrations ORDER BY filename');
    const appliedSet = new Set(appliedRows.map((r) => r.filename));
    const pendingMigrations = diskMigrations.filter((f) => !appliedSet.has(f));
    if (pendingMigrations.length > 0) {
      fail('migrations', 'no_pending_migrations', pendingMigrations);
    } else {
      pass('migrations', 'no_pending_migrations', `${appliedSet.size}/${diskMigrations.length} applied`);
    }

    // 3. Relational integrity checks (orphan detection)
    const relQueries = [
      ['hospital_users_orphan_hospital', 'SELECT COUNT(*) AS n FROM hospital_users hu LEFT JOIN hospitals h ON h.id = hu.hospital_id WHERE h.id IS NULL'],
      ['hospital_users_orphan_user', 'SELECT COUNT(*) AS n FROM hospital_users hu LEFT JOIN users u ON u.id = hu.user_id WHERE u.id IS NULL'],
      ['supplier_users_orphan_supplier', 'SELECT COUNT(*) AS n FROM supplier_users su LEFT JOIN suppliers s ON s.id = su.supplier_id WHERE s.id IS NULL'],
      ['supplier_users_orphan_user', 'SELECT COUNT(*) AS n FROM supplier_users su LEFT JOIN users u ON u.id = su.user_id WHERE u.id IS NULL'],
      ['supplier_verification_orphan', 'SELECT COUNT(*) AS n FROM supplier_verification sv LEFT JOIN suppliers s ON s.id = sv.supplier_id WHERE s.id IS NULL'],
      ['products_orphan_supplier', 'SELECT COUNT(*) AS n FROM products p LEFT JOIN suppliers s ON s.id = p.supplier_id WHERE s.id IS NULL'],
      ['products_orphan_category', 'SELECT COUNT(*) AS n FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE c.id IS NULL'],
      ['orders_orphan_hospital', 'SELECT COUNT(*) AS n FROM orders o LEFT JOIN hospitals h ON h.id = o.hospital_id WHERE h.id IS NULL'],
      ['orders_orphan_supplier', 'SELECT COUNT(*) AS n FROM orders o LEFT JOIN suppliers s ON s.id = o.supplier_id WHERE s.id IS NULL'],
      ['order_items_orphan_order', 'SELECT COUNT(*) AS n FROM order_items oi LEFT JOIN orders o ON o.id = oi.order_id WHERE o.id IS NULL'],
      ['orders_missing_items', 'SELECT COUNT(*) AS n FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id WHERE oi.id IS NULL'],
      ['orders_missing_history', 'SELECT COUNT(*) AS n FROM orders o LEFT JOIN order_status_history h ON h.order_id = o.id WHERE h.id IS NULL'],
      ['payments_orphan_order', 'SELECT COUNT(*) AS n FROM payments p LEFT JOIN orders o ON o.id = p.order_id WHERE o.id IS NULL'],
      ['refunds_orphan_payment', 'SELECT COUNT(*) AS n FROM refunds r LEFT JOIN payments p ON p.id = r.payment_id WHERE p.id IS NULL'],
      ['payouts_orphan_order', 'SELECT COUNT(*) AS n FROM supplier_payouts sp LEFT JOIN orders o ON o.id = sp.order_id WHERE o.id IS NULL'],
      ['disputes_orphan_order', 'SELECT COUNT(*) AS n FROM order_disputes d LEFT JOIN orders o ON o.id = d.order_id WHERE o.id IS NULL'],
      ['warranties_orphan_item', 'SELECT COUNT(*) AS n FROM warranties w LEFT JOIN order_items oi ON oi.id = w.order_item_id WHERE oi.id IS NULL'],
      ['service_requests_orphan_warranty', 'SELECT COUNT(*) AS n FROM service_requests sr LEFT JOIN warranties w ON w.id = sr.warranty_id WHERE sr.warranty_id IS NOT NULL AND w.id IS NULL'],
      ['quotations_orphan_rfq', 'SELECT COUNT(*) AS n FROM quotations q LEFT JOIN rfqs r ON r.id = q.rfq_id WHERE r.id IS NULL'],
    ];
    for (const [name, sql] of relQueries) {
      const [[r]] = await conn.query(sql);
      if (Number(r.n) !== 0) fail('relational', name, Number(r.n));
      else pass('relational', name, 0);
    }

    // 4. Monetary & uniqueness invariants (exact paise checks via integer cents/ROUND)
    const moneyQueries = [
      ['duplicate_order_number', 'SELECT COUNT(*) AS n FROM (SELECT order_number FROM orders WHERE order_number IS NOT NULL GROUP BY order_number HAVING COUNT(*) > 1) t'],
      ['duplicate_po_number', 'SELECT COUNT(*) AS n FROM (SELECT po_number FROM orders WHERE po_number IS NOT NULL GROUP BY po_number HAVING COUNT(*) > 1) t'],
      ['duplicate_razorpay_payment_id', 'SELECT COUNT(*) AS n FROM (SELECT razorpay_payment_id FROM payments WHERE razorpay_payment_id IS NOT NULL GROUP BY razorpay_payment_id HAVING COUNT(*) > 1) t'],
      ['duplicate_negotiation_order_item', 'SELECT COUNT(*) AS n FROM (SELECT negotiation_id FROM order_items WHERE negotiation_id IS NOT NULL GROUP BY negotiation_id HAVING COUNT(*) > 1) t'],
      ['order_subtotal_mismatch', `SELECT COUNT(*) AS n FROM orders o LEFT JOIN (SELECT order_id, ROUND(SUM(line_subtotal), 2) AS s FROM order_items GROUP BY order_id) oi ON oi.order_id = o.id WHERE ROUND(o.subtotal * 100) <> ROUND(COALESCE(oi.s, 0) * 100)`],
      ['order_gst_mismatch', `SELECT COUNT(*) AS n FROM orders o LEFT JOIN (SELECT order_id, ROUND(SUM(line_gst), 2) AS g FROM order_items GROUP BY order_id) oi ON oi.order_id = o.id WHERE ROUND(o.gst_total * 100) <> ROUND(COALESCE(oi.g, 0) * 100)`],
      ['order_gst_split_mismatch', `SELECT COUNT(*) AS n FROM orders WHERE ROUND((cgst_total + sgst_total + igst_total) * 100) <> ROUND(gst_total * 100)`],
      ['order_total_mismatch', `SELECT COUNT(*) AS n FROM orders WHERE ROUND((subtotal + gst_total + freight_charge + installation_charge + service_charge) * 100) <> ROUND(total_amount * 100)`],
      ['overcaptured_orders', `SELECT COUNT(*) AS n FROM orders o JOIN (SELECT order_id, SUM(amount) AS paid FROM payments WHERE status IN ('captured','partially_refunded','refunded') GROUP BY order_id) p ON p.order_id = o.id WHERE ROUND(p.paid * 100) > ROUND(o.total_amount * 100)`],
      ['paid_orders_missing_capture', `SELECT COUNT(*) AS n FROM orders o WHERE o.status IN ('paid','dispatched','delivered','installed','completed') AND (SELECT COALESCE(SUM(amount), 0) FROM payments p WHERE p.order_id = o.id AND p.status IN ('captured','partially_refunded','refunded')) * 100 < o.total_amount * 100 - 0.5`],
      ['paid_orders_bad_payout_count', `SELECT COUNT(*) AS n FROM orders o WHERE o.status IN ('paid','dispatched','delivered','installed','completed') AND (SELECT COUNT(*) FROM supplier_payouts sp WHERE sp.order_id = o.id) <> 1`],
      ['payout_net_mismatch', `SELECT COUNT(*) AS n FROM supplier_payouts WHERE ROUND((gross_amount - platform_fee) * 100) <> ROUND(net_amount * 100)`],
      ['refund_exceeds_payment', `SELECT COUNT(*) AS n FROM payments p JOIN (SELECT payment_id, SUM(amount) AS ref_amt FROM refunds WHERE status = 'processed' GROUP BY payment_id) r ON r.payment_id = p.id WHERE ROUND(r.ref_amt * 100) > ROUND(p.amount * 100)`],
      ['captured_missing_captured_at', `SELECT COUNT(*) AS n FROM payments WHERE status IN ('captured','partially_refunded','refunded') AND captured_at IS NULL`],
      ['negative_order_amounts', `SELECT COUNT(*) AS n FROM orders WHERE subtotal < 0 OR gst_total < 0 OR total_amount < 0 OR freight_charge < 0 OR installation_charge < 0 OR service_charge < 0`],
      ['negative_product_prices', `SELECT COUNT(*) AS n FROM products WHERE unit_price < 0 OR min_order_qty < 1`],
    ];
    for (const [name, sql] of moneyQueries) {
      const [[r]] = await conn.query(sql);
      if (Number(r.n) !== 0) fail('monetary', name, Number(r.n));
      else pass('monetary', name, 0);
    }

    // 5. Uploaded documents restore & SHA-256 verification
    const expectedFiles = new Map((manifest.uploaded_files || []).map((f) => [f.path, f]));
    const diskFiles = await walkFiles(uploadsDir);
    const missingFromDisk = [];
    const hashMismatches = [];
    for (const [rel, info] of expectedFiles.entries()) {
      const full = path.join(uploadsDir, rel);
      if (!fs.existsSync(full)) {
        missingFromDisk.push(rel);
        continue;
      }
      const stat = fs.statSync(full);
      const hash = await sha256File(full);
      if (stat.size !== Number(info.size_bytes) || hash !== info.sha256) {
        hashMismatches.push({ path: rel, expectedSize: info.size_bytes, actualSize: stat.size });
      }
    }
    const extraFiles = diskFiles.filter((f) => !expectedFiles.has(f));
    if (missingFromDisk.length || hashMismatches.length || extraFiles.length) {
      fail('documents', 'archive_hash_match', { missingFromDisk, hashMismatches, extraFiles });
    } else {
      pass('documents', 'archive_hash_match', `${diskFiles.length} files matched byte size and SHA-256`);
    }

    // Cross-check every DB uploaded_files row against restored disk
    const [dbFiles] = await conn.query('SELECT id, stored_name, visibility, size_bytes FROM uploaded_files');
    const missingDbFiles = [];
    for (const f of dbFiles) {
      const rel = f.visibility === 'private' ? `private/${f.stored_name}` : f.stored_name;
      const full = path.join(uploadsDir, rel);
      if (!fs.existsSync(full) || fs.statSync(full).size !== Number(f.size_bytes)) {
        missingDbFiles.push({ id: f.id, rel });
      }
    }
    if (missingDbFiles.length) fail('documents', 'db_uploaded_files_present', missingDbFiles);
    else pass('documents', 'db_uploaded_files_present', `${dbFiles.length} DB rows match restored disk`);

    // 6. Jobs & config prerequisites
    const requiredSettings = [
      'online_order_cap',
      'negotiation_min_unit_price',
      'negotiation_inactivity_days',
      'price_lock_hours',
      'delivery_auto_confirm_days',
      'platform_fee_percent',
      'default_gst_rate',
      'rfq_default_quote_days',
    ];
    const [settingsRows] = await conn.query('SELECT setting_key FROM platform_settings');
    const settingsSet = new Set(settingsRows.map((r) => r.setting_key));
    const missingSettings = requiredSettings.filter((k) => !settingsSet.has(k));
    if (missingSettings.length) fail('config', 'required_platform_settings', missingSettings);
    else pass('config', 'required_platform_settings', `${requiredSettings.length} required keys present`);

    const [termsRows] = await conn.query(`SELECT DISTINCT audience FROM terms_versions`);
    const audiences = new Set(termsRows.map((r) => r.audience));
    if (!audiences.has('buyer') || !audiences.has('supplier')) fail('config', 'terms_versions_present', [...audiences]);
    else pass('config', 'terms_versions_present', 'buyer & supplier terms present');

    const [[sa]] = await conn.query(
      `SELECT COUNT(*) AS n FROM users WHERE user_type = 'admin' AND admin_role = 'super_admin' AND status = 'active'`
    );
    if (Number(sa.n) < 1) fail('config', 'active_super_admin', 0);
    else pass('config', 'active_super_admin', Number(sa.n));

    const [[jobQueues]] = await conn.query(`
      SELECT
        (SELECT COUNT(*) FROM notifications WHERE channel = 'email' AND status = 'pending') AS pending_emails,
        (SELECT COUNT(*) FROM notifications WHERE channel = 'email' AND status = 'failed') AS failed_emails,
        (SELECT COUNT(*) FROM negotiations WHERE status = 'open' AND expires_at < NOW()) AS expired_open_negotiations,
        (SELECT COUNT(*) FROM quotations WHERE status = 'submitted' AND valid_until < CURDATE()) AS expired_submitted_quotations,
        (SELECT COUNT(*) FROM deliveries d JOIN orders o ON o.id = d.order_id WHERE d.auto_confirm_at IS NOT NULL AND d.auto_confirm_at <= NOW() AND o.status IN ('delivered','installed')) AS due_auto_confirms
    `);
    pass('jobs', 'queue_prerequisites_snapshot', jobQueues);

    const failed = checks.filter((c) => !c.ok);
    const report = {
      ok: failed.length === 0,
      verified_at_utc: new Date().toISOString(),
      mysql: meta,
      target_database: database,
      table_count: actualTables.length,
      table_counts: actualCounts,
      uploaded_file_count: diskFiles.length,
      pending_migrations: pendingMigrations,
      job_queues: jobQueues,
      total_checks: checks.length,
      failed_count: failed.length,
      failed_checks: failed,
      verify_ms: Date.now() - startedAt,
      checks,
    };

    if (outFile) fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
    console.log(JSON.stringify({
      ok: report.ok,
      tables: report.table_count,
      files: report.uploaded_file_count,
      checks: report.total_checks,
      failed: report.failed_count,
      verify_ms: report.verify_ms,
      job_queues: report.job_queues,
    }));
    if (!report.ok) {
      console.error('FAILED_CHECKS:', JSON.stringify(failed, null, 2));
      process.exitCode = 1;
    }
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('VERIFY_ERROR:', err.message);
  process.exit(1);
});
