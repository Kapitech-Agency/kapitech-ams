import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('lead submissions enqueue durable internal events, not external Telegram dispatch', async () => {
  const source=await fs.readFile(path.join(root,'server/routes.ts'),'utf8');
  const repo=await fs.readFile(path.join(root,'server/postgres-lead-repository.ts'),'utf8');
  assert.ok(source.includes('await postgresLeadRepository.create('));
  assert.doesNotMatch(source,/void dispatchLeadTelegramNotification\(newLead/);
  assert.match(repo,/enqueueInternalNotification\(client/);
  assert.match(repo,/lead.submitted:/);
});

test('production readiness checks runtime notification credentials when channels are enabled', async () => {
  const source = await fs.readFile(path.join(root, 'server/routes.ts'), 'utf8');

  assert.ok(source.includes('notificationSettings.isTelegramActive'));
  assert.ok(source.includes('KAPITECH_TELEGRAM_BOT_TOKEN'));
  assert.ok(source.includes('notificationSettings.isEmailActive'));
  assert.ok(source.includes('const notificationsReady = !notificationSettings.isTelegramActive&&!notificationSettings.isEmailActive'));
  assert.ok(source.includes('notifications:notifications.ready'));
});

test('PostgreSQL notification settings remain secret-safe during lead dispatch', async () => {
  const source = await fs.readFile(path.join(root, 'server/postgres-notification-settings-repository.ts'), 'utf8');

  assert.ok(!source.includes('telegram_bot_token'));
  assert.ok(!source.includes('telegramBotToken'));
});
