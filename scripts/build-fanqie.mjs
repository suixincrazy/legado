import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildSync} from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'lib/fanqie-local');
buildSync({
  stdin: {contents: "module.exports = require('crypto-js/core'); require('crypto-js/enc-base64'); require('crypto-js/md5'); require('crypto-js/sha512'); require('crypto-js/aes');", resolveDir: root},
  bundle: true, format: 'iife', globalName: 'FQCryptoJS', minify: true,
  target: 'es2017', platform: 'browser', outfile: path.join(dir, 'crypto-js.min.js'),
});
const read = name => fs.readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n');
const block = '// BEGIN FANQIE LOCAL\n/*\n' + read('LICENSE.crypto-js') + '*/\nif (typeof CryptoJS === "undefined") {\n' + read('crypto-js.min.js') + '\nvar CryptoJS = FQCryptoJS;\n}\n' + read('fanqie-local.js') + '\n' + read('fanqie-adapter.js') + '\n// END FANQIE LOCAL';
const directory = path.join(root, 'conf/storage/book_sources');
for (const name of fs.readdirSync(directory).filter(name => name.endsWith('.json'))) {
  const file = path.join(directory, name), sources = JSON.parse(fs.readFileSync(file, 'utf8'));
  let changed = false;
  for (const source of sources) {
    if (!/^https:\/\/reading\.snssdk\.com#mgz0326(?:-legacy)?$/.test(source.bookSourceUrl)) continue;
    const before = source.jsLib;
    if (!before.includes('// BEGIN FANQIE LOCAL') || !before.includes('// END FANQIE LOCAL')) throw new Error('Missing embedded library markers');
    source.jsLib = before.replace(/\/\/ BEGIN FANQIE LOCAL[\s\S]*?\/\/ END FANQIE LOCAL/, () => block);
    if (before !== source.jsLib) {
      source.lastUpdateTime = Date.now();
      changed = true;
    }
  }
  if (changed) fs.writeFileSync(file, JSON.stringify(sources, null, 2) + '\n');
}
