'use strict';

const express = require('express');
const { authenticate, loadContextWithMeta, isTokenRevokedByPasswordChange } = require('../middleware/auth');
const realtime = require('../services/realtime');

const router = express.Router();

const normIp = (req) => String(req.ip || '').replace(/^::ffff:/, '').toLowerCase();

const makeVerifySession = (tokenPca) => async (userId, tokenIat) => {
  const loaded = await loadContextWithMeta(userId);
  if (!loaded || loaded.ctx.status !== 'active') return 'revoked';
  if (isTokenRevokedByPasswordChange(tokenIat, tokenPca, loaded.passwordChangedAt)) {
    return 'revoked';
  }
  return loaded.ctx;
};

// Public catalog-only invalidation stream (no tenant/user/entity data).
router.get('/public', (req, res) => {
  realtime.attachClient({
    req,
    res,
    kind: 'public',
    ip: normIp(req),
  });
});

// Authenticated tenant- and role-scoped invalidation stream using Authorization: Bearer <token>.
router.get('/', authenticate, (req, res) => {
  realtime.attachClient({
    req,
    res,
    kind: 'auth',
    user: req.user,
    tokenIat: typeof req.tokenIat === 'number' ? req.tokenIat : null,
    tokenExp: typeof req.tokenExp === 'number' ? req.tokenExp : null,
    ip: normIp(req),
    verifyAuth: makeVerifySession(req.tokenPca),
  });
});

module.exports = router;
