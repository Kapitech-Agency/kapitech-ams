import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

test('bootstrap uses the same explicit theme as the workspace with a light default', async () => {
  const html = await readFile('index.html', 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  for (const [saved, expected] of [[null, 'light'], ['light', 'light'], ['dark', 'dark'], ['invalid', 'light']]) {
    const dataset: Record<string, string> = {};
    runInNewContext(script, {document:{documentElement:{dataset}},localStorage:{getItem:(key:string) => key==='kapitech_ams_theme_v2'?saved:'dark'}});
    assert.equal(dataset.theme, expected);
  }
  const dataset: Record<string, string> = {};
  runInNewContext(script, {document:{documentElement:{dataset}},localStorage:{getItem:()=>{throw Error('storage unavailable')}}});
  assert.equal(dataset.theme, 'light');
});