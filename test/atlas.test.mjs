import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';

test('a shared atlas link has a local illustrated preview and descriptive text', () => {
  const home = new URL('../index.html', import.meta.url);
  const html = readFileSync(home, 'utf8');
  const image = html.match(/property="og:image" content="(\.\/[^"#]+)"/)?.[1];
  assert.ok(image, 'missing relative preview image');
  assert.ok(statSync(new URL(image, home)).size <= 200_000);
  for (const field of ['og:title', 'og:description', 'og:image:alt']) {
    assert.ok(html.includes(`property="${field}" content="`), field);
  }
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
});
