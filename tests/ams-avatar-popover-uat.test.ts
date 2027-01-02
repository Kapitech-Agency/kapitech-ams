import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
test('Avatar group list is scrollable and opens independent actual member profile preview',()=>{
 const s=readFileSync('src/components/admin/AvatarGroup.tsx','utf8');
 assert.match(s,/maxMenuHeight=\{320\}[^>]*overflow-y-auto/);
 assert.match(s,/aria-label=\{'Open profile for '\+p.name\}/);
 assert.match(s,/setOpen\(false\);setSelected\(p\)/);
 assert.match(s,/<\/DropdownPortal>[\s\S]*?selected&&<ProfileIdentity[\s\S]*?detachedPreview/);
 const profile=readFileSync('src/components/admin/ProfileIdentity.tsx','utf8');
 assert.match(profile,/useState\(detachedPreview\)/);
 assert.match(profile,/title=\{compact \? profile.name : undefined\}/);
 assert.match(profile,/onPreviewDismiss\?\.\(\)/);
});
