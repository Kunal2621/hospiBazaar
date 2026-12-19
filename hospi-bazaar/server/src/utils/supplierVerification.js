'use strict';

// These read queries alias the supplier as s. Keep historical records visible when a supplier loses verification.
const supplierVerified = "(s.account_status = 'active' AND COALESCE(sv.verification_status = 'verified', 0))";
const supplierVerificationJoin = 'LEFT JOIN supplier_verification sv ON sv.supplier_id = s.id';

module.exports = { supplierVerified, supplierVerificationJoin };
