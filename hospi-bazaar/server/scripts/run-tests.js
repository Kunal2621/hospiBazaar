'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const testDir = path.join(__dirname, '..', 'test');
const preferred = ['api.test.js', 'commerce.test.js'];
const files = fs
  .readdirSync(testDir)
  .filter((f) => f.endsWith('.test.js'))
  .sort((a, b) => {
    const ia = preferred.indexOf(a);
    const ib = preferred.indexOf(b);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    return a.localeCompare(b);
  })
  .map((f) => path.join('test', f));

execFileSync(process.execPath, ['--test', '--test-concurrency=1', ...files], {
  cwd: path.join(__dirname, '..'),
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'test' },
});
