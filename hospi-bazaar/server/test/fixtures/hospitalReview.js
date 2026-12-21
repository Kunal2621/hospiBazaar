'use strict';

const assert = require('node:assert/strict');
const request = require('supertest');

const review = {
  source: 'official_registry',
  reference: 'Synthetic authority register verification',
  checklist: { facility_name: true, address: true, registration: true, validity: true, authorized_contact: true },
};

async function uploadEvidence(app, token) {
  const upload = await request(app).post('/api/uploads?purpose=hospital-verification')
    .set('Authorization', 'Bearer ' + token)
    .attach('file', Buffer.from('%PDF-1.4\nTest fixture\n%%EOF'), { filename: 'facility.pdf', contentType: 'application/pdf' });
  assert.equal(upload.status, 201, JSON.stringify(upload.body));
  return upload.body.url;
}

function submitEvidence(app, token, url, extra = {}) {
  return request(app).put('/api/hospitals/me/verification-evidence').set('Authorization', 'Bearer ' + token)
    .send({ issuing_authority: 'Synthetic District Registration Authority', evidence_type: 'facility_registration', certificate_url: url, ...extra });
}

module.exports = { review, uploadEvidence, submitEvidence };
