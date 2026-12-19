import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, readFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AlertsData, BrowserSession, CheckResult, Monitor, SettingsData } from '../src/shared/contracts.ts';
import { openDatabase } from '../src/server/database.ts';
import { testServer } from './fixtures.ts';

const check = (status: CheckResult['status'], checkedAt: number): CheckResult => ({
  status, checkedAt, responseMs: 23, httpStatus: status === 'up' ? 200 : 503, error: status === 'up' ? null : 'http',
});

async function signedIn(client: ReturnType<Awaited<ReturnType<typeof testServer>>['client']>, email: string) {
  assert.equal((await client.signUp(email)).status, 204);
  assert.equal((await client.signIn(email)).status, 204);
  const { user } = await (await client.send('/session')).json() as BrowserSession;
  assert.ok(user);
  return user;
}

function add(store: Awaited<ReturnType<typeof testServer>>['store'], owner: string, name: string) {
  const monitor = store.add(owner, name, 'https://status.pulsewatch.test/' + encodeURIComponent(name), 100, 10);
  assert.equal(typeof monitor, 'object');
  return monitor as Monitor;
}

test('registra início e recuperação uma vez, aplica preferências por evento e mantém histórico após remoção', async (t) => {
  const { client, store } = await testServer(t);
  const browser = client();
  const owner = await signedIn(browser, 'alertas@example.test');
  const monitor = add(store, owner.id, 'Fila de teste');
  const from = Date.now() - 1000;
  for (const [i, status] of (['up', 'down', 'down', 'up', 'up'] as const).entries()) {
    store.record(monitor.id, check(status, from + i));
  }
  store.record(monitor.id, check('down', from)); // Uma medição anterior à situação corrente não reabre a ocorrência.
  let data = await (await browser.send('/alerts')).json() as AlertsData;
  assert.deepEqual(data.alerts.map(({ kind }) => kind), ['recovery', 'outage']);
  assert.equal(data.unreadCount, 2);
  assert.equal(data.alerts[0].occurredAt, from + 3);

  const preference = '/settings/monitors/' + monitor.id;
  assert.equal((await browser.send(preference, { method: 'PUT', body: { outage: false, recovery: true } })).status, 204);
  store.record(monitor.id, check('down', from + 5));
  store.record(monitor.id, check('down', from + 6));
  store.record(monitor.id, check('up', from + 7));
  assert.equal((await browser.send(preference, { method: 'PUT', body: { outage: true, recovery: false } })).status, 204);
  store.record(monitor.id, check('down', from + 8));
  store.record(monitor.id, check('up', from + 9));
  data = await (await browser.send('/alerts?monitorId=' + monitor.id)).json() as AlertsData;
  assert.deepEqual(data.alerts.map(({ kind }) => kind), ['outage', 'recovery', 'recovery', 'outage']);
  assert.ok(data.alerts.every(({ monitorActive }) => monitorActive));

  assert.equal((await browser.send('/monitors/' + monitor.id, { method: 'DELETE' })).status, 204);
  data = await (await browser.send('/alerts?monitorId=' + monitor.id)).json() as AlertsData;
  assert.equal(data.alerts.length, 4);
  assert.deepEqual(data.monitors, [{ id: monitor.id, name: monitor.name, active: false }]);
  assert.ok(data.alerts.every(({ monitorActive }) => !monitorActive));
  assert.equal((await browser.send(preference, { method: 'PUT', body: { outage: true, recovery: false } })).status, 404);
});

test('escopa alertas, leitura e configurações à sessão e valida origem e conteúdo', async (t) => {
  const { client, store } = await testServer(t);
  const first = client();
  const second = client();
  const owner = await signedIn(first, 'operador-a@example.test');
  const other = await signedIn(second, 'operador-b@example.test');
  const target = add(store, owner.id, 'Serviço privado');
  const ownTarget = add(store, other.id, 'Serviço de outra conta');
  store.record(target.id, check('down', Date.now()));
  store.record(ownTarget.id, check('up', Date.now()));
  const initial = await (await first.send('/settings')).json() as SettingsData;
  assert.equal(initial.period, '24h');
  assert.deepEqual(initial.monitors, [{ id: target.id, name: target.name, outage: true, recovery: true }]);
  const { alerts: [alert] } = await (await first.send('/alerts?state=unread')).json() as AlertsData;
  assert.equal(alert.kind, 'outage');
  assert.equal((await client().send('/alerts')).status, 401);
  assert.equal((await client().send('/settings')).status, 401);
  assert.equal((await client().send('/alerts/unread-count')).status, 401);
  assert.deepEqual(await (await first.send('/alerts/unread-count')).json(), { unreadCount: 1 });
  assert.deepEqual(await (await second.send('/alerts/unread-count')).json(), { unreadCount: 0 });
  const isolated = await (await second.send('/alerts')).json() as AlertsData;
  assert.deepEqual(isolated.alerts, []);
  assert.equal(isolated.unreadCount, 0);
  assert.deepEqual(isolated.monitors.map(({ id }) => id), [ownTarget.id]);

  const readPath = '/alerts/' + alert.id;
  const preference = '/settings/monitors/' + target.id;
  assert.equal((await second.send('/alerts?monitorId=' + target.id)).status, 404);
  assert.equal((await second.send(readPath, { method: 'PATCH', body: { read: true } })).status, 404);
  assert.equal((await second.send(preference, { method: 'PUT', body: { outage: false, recovery: false } })).status, 404);
  assert.equal((await first.send(readPath, { method: 'PATCH', origin: false, body: { read: true } })).status, 403);
  assert.equal((await first.send(preference, { method: 'PUT', origin: 'https://other.example.test',
    body: { outage: false, recovery: false } })).status, 403);
  assert.equal((await first.send(readPath, { method: 'PATCH', body: { read: 'yes' } })).status, 400);
  assert.equal((await first.send('/alerts?state=unknown')).status, 400);
  assert.equal((await first.send('/alerts?before=1e8')).status, 400);
  assert.equal((await first.send('/settings/account', { method: 'PUT', body: { name: 'X', period: '48h' } })).status, 400);
  assert.equal((await first.send('/settings/account', { method: 'PUT', body: { name: 'Operador A', period: '48h' } })).status, 400);

  assert.equal((await first.send(readPath, { method: 'PATCH', body: { read: true } })).status, 204);
  const { alerts: [read] } = await (await first.send('/alerts?state=read')).json() as AlertsData;
  assert.equal(read.id, alert.id);
  assert.ok(read.readAt);
  assert.equal((await first.send(readPath, { method: 'PATCH', body: { read: true } })).status, 204);
  const repeated = await (await first.send('/alerts?state=read')).json() as AlertsData;
  assert.equal(repeated.alerts[0]?.readAt, read.readAt);
  assert.equal(repeated.unreadCount, 0);
  assert.equal((await first.send(readPath, { method: 'PATCH', body: { read: false } })).status, 204);
  assert.equal((await (await first.send('/alerts?state=unread')).json() as AlertsData).unreadCount, 1);

  const profile = await first.send('/settings/account', {
    method: 'PUT', body: { name: '  Operador atualizado  ', period: '7d', ownerId: other.id, email: other.email },
  });
  assert.equal(profile.status, 200);
  const session = await (await first.send('/session')).json() as BrowserSession;
  assert.equal(session.user?.name, 'Operador atualizado');
  assert.equal(session.user?.email, owner.email);
  assert.equal(session.preferredPeriod, '7d');
  const otherSession = await (await second.send('/session')).json() as BrowserSession;
  assert.deepEqual(otherSession.user, other);
  assert.equal(otherSession.preferredPeriod, '24h');
});

test('pagina o histórico sem repetir eventos quando chega um alerta novo', async (t) => {
  const { client, store } = await testServer(t);
  const browser = client();
  const owner = await signedIn(browser, 'historico@example.test');
  const monitor = add(store, owner.id, 'Fila');
  const from = Date.now() - 1000;
  for (let i = 0; i < 31; i++) store.record(monitor.id, check(i % 2 ? 'up' : 'down', from + i));
  const first = await (await browser.send('/alerts')).json() as AlertsData;
  assert.equal(first.alerts.length, 25);
  assert.ok(first.next);
  store.record(monitor.id, check('up', from + 32));
  const second = await (await browser.send('/alerts?before=' + first.next)).json() as AlertsData;
  assert.equal(second.alerts.length, 6);
  assert.equal(second.next, null);
  assert.equal(second.unreadCount, 32);
  const history = [...first.alerts, ...second.alerts].map(({ id }) => id);
  assert.equal(new Set(history).size, 31);
  assert.deepEqual(history, history.toSorted((a, b) => b - a));
});

test('migra uma cópia SQLite da aplicação v1 sem recriar sessão ou checagens e mantém leitura e preferências ao reabrir', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pulsewatch-v3-'));
  const path = join(dir, 'upgrade.sqlite');
  const originalPath = join(dir, 'v1-original.sqlite');
  const first = await testServer(t, { path: originalPath });
  t.after(async () => { await first.stop(); unlinkSync(originalPath); unlinkSync(path); rmdirSync(dir); });
  const browser = first.client();
  const owner = await signedIn(browser, 'migracao@example.test');
  const monitor = add(first.store, owner.id, 'API legada');
  const from = Date.now() - 1000;
  first.store.record(monitor.id, check('down', from));
  const oldCheck = first.store.history(owner.id, monitor.id)[0];
  // Descarta somente as tabelas/trigger adicionados em v4 para montar um arquivo v3 fiel em disco.
  first.database.exec(`DROP TRIGGER checks_notify;
    DROP TABLE alerts; DROP TABLE monitor_alert_preferences; DROP TABLE account_preferences;
    PRAGMA user_version = 3;`);
  await first.stop();
  const original = readFileSync(originalPath);
  copyFileSync(originalPath, path);

  const migrated = await testServer(t, { path, intervalMs: 300000 });
  const restored = migrated.client(browser.cookie());
  try {
    assert.equal(migrated.database.prepare('PRAGMA user_version').get()?.user_version, 4);
    assert.deepEqual((await (await restored.send('/session')).json() as BrowserSession).user, owner);
    assert.deepEqual(migrated.store.get(owner.id, monitor.id), monitor);
    assert.deepEqual(migrated.store.history(owner.id, monitor.id), [oldCheck]);
    assert.deepEqual(readFileSync(originalPath), original);
    assert.deepEqual((await (await restored.send('/alerts')).json() as AlertsData).alerts, []);

    migrated.store.record(monitor.id, check('up', from + 10));
    const firstAlert = (await (await restored.send('/alerts')).json() as AlertsData).alerts[0];
    assert.equal(firstAlert.kind, 'recovery');
    assert.equal((await restored.send('/alerts/' + firstAlert.id, { method: 'PATCH', body: { read: true } })).status, 204);
    assert.equal((await restored.send('/settings/account', { method: 'PUT', body: { name: 'Conta migrada', period: '7d' } })).status, 200);
    assert.equal((await restored.send('/settings/monitors/' + monitor.id, { method: 'PUT', body: { outage: false, recovery: true } })).status, 204);
  } finally {
    await migrated.stop();
  }

  const reopened = openDatabase(path);
  try {
    assert.deepEqual(reopened.prepare('PRAGMA foreign_key_check').all(), []);
    assert.equal(reopened.prepare('SELECT period FROM account_preferences').get()?.period, '7d');
    assert.equal(reopened.prepare('SELECT outage FROM monitor_alert_preferences').get()?.outage, 0);
    assert.ok(reopened.prepare('SELECT read_at FROM alerts').get()?.read_at);
    assert.equal(reopened.prepare('SELECT COUNT(*) AS total FROM checks').get()?.total, 2);
  } finally {
    reopened.close();
  }
});
