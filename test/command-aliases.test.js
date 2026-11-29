'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pluginDir = path.join(__dirname, '..', 'plugins');

test('literal plugin command aliases are unique across files', () => {
  const owners = new Map();
  const duplicates = [];
  for (const file of fs.readdirSync(pluginDir).filter(name => name.endsWith('.js'))) {
    const source = fs.readFileSync(path.join(pluginDir, file), 'utf8');
    for (const match of source.matchAll(/command\s*:\s*\[([^\]]*)\]/gs)) {
      for (const alias of match[1].matchAll(/['\"]([a-z0-9_-]+)['\"]/gi)) {
        const normalized = alias[1].toLowerCase();
        if (owners.has(normalized)) duplicates.push(`.${normalized}: ${owners.get(normalized)} and ${file}`);
        else owners.set(normalized, file);
      }
    }
  }
  assert.deepEqual(duplicates, [], `Duplicate aliases: ${duplicates.join('; ')}`);
});
