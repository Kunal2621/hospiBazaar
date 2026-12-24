'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const request = require('supertest');
const app = require('../src/app');
const { pool } = require('../src/db');
const { signToken } = require('../src/middleware/auth');

after(() => pool.end());

async function createAdmin() {
  const [row] = await pool.query(
    `INSERT INTO users (user_type, admin_role, full_name, email, mobile, password_hash)
     VALUES ('admin', 'super_admin', 'QA Admin', ?, '9000000000', 'unused')`,
    [`phase3-${randomUUID()}@example.test`]);
  return row.insertId;
}

function change(action, actor, target) {
  const url = `/api/admin/users/${target}`;
  const operation = action === 'suspend'
    ? request(app).post(`${url}/suspend`).send({ reason: 'QA fixture' })
    : request(app).patch(`${url}/role`).send({ admin_role: 'support' });
  return operation.set('Authorization', `Bearer ${signToken(actor)}`);
}

for (const actions of [['demote', 'demote'], ['suspend', 'suspend'], ['demote', 'suspend']]) {
  test(`Overlapping admin changes preserve an active actor and one audit entry: ${actions.join(' / ')}`, async () => {
    const a = await createAdmin();
    const b = await createAdmin();
    const ids = [a, b];
    try {
      const responses = await Promise.all([change(actions[0], a, b), change(actions[1], b, a)]);
      const winner = responses.findIndex(response => response.status === 200);
      assert.notEqual(winner, -1, `HTTP results: ${responses.map(r => r.status)}`);
      const loser = 1 - winner;
      // Authentication can already see the suspension if it runs after the first commit.
      const denied = responses[loser].status;
      assert.ok(denied === 403 || (actions[winner] === 'suspend' && denied === 401), `HTTP result: ${denied}`);

      const [users] = await pool.query('SELECT id, status, admin_role FROM users WHERE id IN (?, ?) ORDER BY id', ids);
      assert.deepEqual(users[winner], { id: ids[winner], status: 'active', admin_role: 'super_admin' });
      const suspended = actions[winner] === 'suspend';
      assert.deepEqual(users[loser], {
        id: ids[loser], status: suspended ? 'suspended' : 'active', admin_role: suspended ? 'super_admin' : 'support',
      });
      const [audit] = await pool.query(
        "SELECT actor_id, entity_id, action FROM audit_logs WHERE entity_type = 'user' AND entity_id IN (?, ?)", ids);
      assert.deepEqual(audit, [{
        actor_id: ids[winner], entity_id: ids[loser], action: suspended ? 'admin_user.suspended' : 'admin_user.role_changed',
      }]);
    } finally {
      await pool.query("DELETE FROM audit_logs WHERE entity_type = 'user' AND entity_id IN (?, ?)", ids);
      await pool.query('DELETE FROM users WHERE id IN (?, ?)', ids);
    }
  });
}
