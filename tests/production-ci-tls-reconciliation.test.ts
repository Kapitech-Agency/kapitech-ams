import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('compiled CI smoke uses verified TLS, PostgreSQL 17, and exercises native reconciliation',()=>{
 const source=fs.readFileSync('.github/workflows/ams-ci.yml','utf8');
 assert.ok(source.includes('image: postgres:17'));
 assert.ok(source.includes('tests/native-reconciliation-api-integration.test.ts'));
 const before=source.indexOf('Configure verified TLS for compiled runtime smoke'),start=source.indexOf('Production HTTP smoke test');
 assert.ok(before>=0&&before<start);
 const setup=source.slice(before,start);assert.ok(setup.includes('NODE_EXTRA_CA_CERTS'));assert.ok(setup.includes('ALTER SYSTEM SET ssl'));assert.ok(setup.includes('subjectAltName=DNS:localhost,IP:127.0.0.1'));
 const smoke=source.slice(start);assert.ok(smoke.includes('KAPITECH_POSTGRES_SSL: require'));assert.ok(smoke.includes("KAPITECH_POSTGRES_SSL_REJECT_UNAUTHORIZED: 'true'"));assert.ok(!smoke.includes('KAPITECH_POSTGRES_SSL: disable'));assert.ok(smoke.includes('pg_stat_ssl'));
});
