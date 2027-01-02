import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file: string) => readFileSync(file, 'utf8');

test('account profile uses real identity, readable grouped rows, and a truthful missing value', () => {
  const content = read('src/components/admin/AccountProfileWorkspace.tsx');
  assert.match(content, /<UserAvatar name=\{name\} imageUrl=\{avatarUrl\} size="lg"/);
  assert.doesNotMatch(content, /online|completeness|sample profile/);
  assert.match(content, /<dl className="ams-account-data">/);
  assert.match(content, /value\?\.trim\(\) \|\| 'Not provided'/);
  const profile = read('src/components/admin/ProfileIdentity.tsx');
  assert.match(profile, /title=\{actionMenu \? 'My profile' : 'Public profile'\}/);
  const own = profile.slice(profile.indexOf('{actionMenu ? (\n          <div className="ams-account-workspace"'), profile.indexOf('        ) : (\n        <div className="space-y-4"'));
  assert.ok(own.includes('Work account'));
  assert.ok(own.includes('Last sign-in'));
  assert.ok(own.includes('Personal details'));
  assert.doesNotMatch(own, /Profile completeness|online|Sign out/);
  assert.match(profile, /onLogout && !actionMenu/);
});

test('profile editor keeps full-width fields, associated labels, and protected company account context', () => {
  const edit = read('src/components/admin/UserProfileSettingsModal.tsx');
  const css = read('src/components/admin/AccountProfileWorkspace.css');
  assert.match(edit, /initialFocusRef=\{nameInputRef\}/);
  for (const suffix of ['name','bio','email','phone']) {
    assert.ok(edit.includes("htmlFor={slug + '-"+suffix+"'}"));
    assert.ok(edit.includes("id={slug + '-"+suffix+"'}"));
  }
  assert.match(edit, /aria-invalid=\{!emailValid \|\| undefined\}/);
  assert.match(edit, /nameValid \|\| !emailValid/);
  assert.match(edit, /title="Company-managed account"/);
  assert.match(edit, /api\.auth\.saveProfile\(/);
  assert.match(edit, /api\.auth\.profile\(/);
  assert.doesNotMatch(edit,/cacheAdminSession|api\.auth\.updateUser/);
  assert.match(edit, /saved\.displayName/);
  assert.match(edit, /closeOnOutsideClick=\{!isDirty && !saving\}/);
  assert.match(edit, /if \(isDirty\) \{ setDiscardOpen\(true\); return; \}/);
  assert.match(edit, /Discard unsaved changes\?/);
  assert.match(edit, /Keep editing/);
  assert.match(css, /ams-account-field>textarea\{[\s\S]*?width:100%/);
  assert.match(css, /@container ams-drawer \(max-width:399px\)/);
  assert.match(css, /min-height:var\(--ams-space-48\);font-size:var\(--ams-type-title\)/);
  assert.match(edit, /initialFocusRef=\{keepEditingRef\}/);
  assert.match(edit, /if \(isDirty && status\?\.success\) setStatus\(null\)/);
  assert.match(edit, /\},\[open,user\?\.id,loadAttempt\]\);/);
});
