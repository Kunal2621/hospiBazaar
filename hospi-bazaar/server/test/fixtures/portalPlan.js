'use strict';

const { randomUUID } = require('node:crypto');

const listingDetails = {
  brand: 'Test Brand',
  model_number: 'MODEL-01',
  sku: '000001',
  short_description: 'A finished test product',
  description: 'Synthetic product used for portal workflow tests.',
  hsn_code: '00000001',
  stock_quantity: 100000,
  default_transport_percent: 0,
  lead_time_days: 3,
  warranty_months: 12,
};

async function serviceEvidence(api, token, photo = true) {
  const content = photo ? Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x01]) : Buffer.from('00000014667479706d7034320000000069736f6d', 'hex');
  const response = await api('post', '/api/uploads/service-media', token)
    .attach('file', content, { filename: photo ? 'equipment.jpg' : 'equipment.mp4', contentType: photo ? 'image/jpeg' : 'video/mp4' });
  if (response.status !== 201) throw new Error(JSON.stringify(response.body));
  return { description: 'The equipment needs inspection.', submission_key: randomUUID(), media: [response.body.url] };
}

module.exports = { listingDetails, serviceEvidence };
