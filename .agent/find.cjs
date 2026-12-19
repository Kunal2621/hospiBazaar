// Read-only literal lookup. Print locations only, never file contents.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..', 'hospi-bazaar');
const query = process.argv.slice(2).join(' ').trim().toLowerCase();
if (!query) {
  console.error('Usage: node .agent/find.cjs <literal>');
  process.exit(2);
}

const hits = [];
function scan(dir) {
  if (!fs.existsSync(path.join(root, dir))) return;
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const file = dir + '/' + entry.name;
    if (entry.isDirectory()) {
      if (!['dist', 'coverage', 'node_modules'].includes(entry.name)) scan(file);
    } else if (entry.isFile() && /\.(jsx?|css|sql)$/.test(file)) {
      const lines = fs.readFileSync(path.join(root, file), 'utf8').split('\n');
      const matches = [];
      lines.forEach((line, i) => {
        if (line.toLowerCase().includes(query)) matches.push(i + 1);
      });
      const inPath = file.toLowerCase().includes(query);
      if (inPath || matches.length) hits.push({ file, matches, inPath });
    }
  }
}
for (const dir of ['client/src', 'server/src', 'server/test', 'db/migrations']) scan(dir);
hits.sort((a, b) => b.inPath - a.inPath || b.matches.length - a.matches.length || a.file.localeCompare(b.file));
for (const { file, matches } of hits.slice(0, 12)) {
  const suffix = matches.length ? ':' + matches.slice(0, 3).join(',') : '';
  console.log('hospi-bazaar/' + file + suffix);
}
if (!hits.length) console.log('No matches in client/src, server/src, server/test or db/migrations.');
if (hits.length > 12) console.log('Showing 12 of ' + hits.length + ' files. Narrow the query for more specific results.');
