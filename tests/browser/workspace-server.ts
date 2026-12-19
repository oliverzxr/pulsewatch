import { resolve } from 'node:path';
import { createApi } from '../../src/server/api.ts';
import { createAuth } from '../../src/server/auth.ts';
import { openDatabase } from '../../src/server/database.ts';
import type { Probe } from '../../src/server/probe.ts';
import { createScheduler } from '../../src/server/scheduler.ts';
import { authSettings } from '../../src/server/settings.ts';
import { openStore } from '../../src/server/store.ts';

const port = Number(process.env.PULSEWATCH_FIXTURE_PORT ?? 3302);
const intervalMs = 300000;
const database = openDatabase(':memory:');
const settings = authSettings(':memory:', 'http://127.0.0.1:' + port);
const store = openStore(database);
const auth = createAuth(database, settings);
const checksByUrl = new Map<string, number>();

// Fixed sequences for browser scenarios. The fixture has no outbound transport.
const probe: Probe = async (url) => {
  const count = (checksByUrl.get(url) ?? 0) + 1;
  checksByUrl.set(url, count);
  const down = new URL(url).hostname === 'status.pulsewatch.test' && [1, 2, 4].includes(count);
  return { status: down ? 'down' : 'up', httpStatus: down ? 503 : 200,
    responseMs: down ? 94 : 26, error: down ? 'http' : null, checkedAt: Date.now() };
};
const scheduler = createScheduler(store, probe, intervalMs);
const server = createApi({ store, scheduler, intervalMs, webRoot: resolve('dist/web'), auth, ...settings });
server.listen(port, '127.0.0.1', () => scheduler.start());

function close() {
  server.close(() => { void scheduler.stop().finally(() => database.close()); });
}
process.once('SIGINT', close);
process.once('SIGTERM', close);
