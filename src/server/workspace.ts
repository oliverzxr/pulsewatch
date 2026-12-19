import type { DatabaseSync } from 'node:sqlite';
import { alertPageSize } from '../shared/contracts.ts';
import type { Alert, AlertMonitor, AlertQuery, AlertsData, MonitorAlertPreference, Period, SessionUser } from '../shared/contracts.ts';

type StoredAlert = Omit<Alert, 'monitorActive'> & { monitorActive: number };
type StoredMonitor = Omit<AlertMonitor, 'active'> & { active: number };
type StoredPreference = Omit<MonitorAlertPreference, 'outage' | 'recovery'> & { outage: number; recovery: number };

export function openWorkspaceStore(db: DatabaseSync) {
  const accountPeriod = db.prepare('SELECT period FROM account_preferences WHERE owner_id = ?');
  const updateUser = db.prepare(`UPDATE "user" SET name = ?, updatedAt = ?
    WHERE id = ? RETURNING id, name, email`);
  const savePeriod = db.prepare(`INSERT INTO account_preferences (owner_id, period) VALUES (?, ?)
    ON CONFLICT (owner_id) DO UPDATE SET period = excluded.period`);
  const preferences = db.prepare(`SELECT m.id, m.name, COALESCE(p.outage, 1) AS outage,
    COALESCE(p.recovery, 1) AS recovery FROM monitors m
    LEFT JOIN monitor_alert_preferences p ON p.monitor_id = m.id
    WHERE m.owner_id = ? ORDER BY m.name COLLATE NOCASE, m.id`);
  const saveMonitor = db.prepare(`INSERT INTO monitor_alert_preferences (monitor_id, outage, recovery)
    SELECT id, ?, ? FROM monitors WHERE owner_id = ? AND id = ?
    ON CONFLICT (monitor_id) DO UPDATE SET outage = excluded.outage, recovery = excluded.recovery`);
  const alertMonitors = db.prepare(`SELECT id, name, 1 AS active FROM monitors WHERE owner_id = ?
    UNION ALL
    SELECT a.monitor_id AS id, MAX(a.monitor_name) AS name, 0 AS active FROM alerts a
    WHERE a.owner_id = ? AND a.monitor_id NOT IN (SELECT id FROM monitors WHERE owner_id = a.owner_id)
    GROUP BY a.monitor_id ORDER BY active DESC, name COLLATE NOCASE, id`);
  const alerts = db.prepare(`SELECT a.id, a.monitor_id AS monitorId, COALESCE(m.name, a.monitor_name) AS monitorName,
    a.kind, a.occurred_at AS occurredAt, a.read_at AS readAt, m.id IS NOT NULL AS monitorActive
    FROM alerts a LEFT JOIN monitors m ON m.id = a.monitor_id AND m.owner_id = a.owner_id
    WHERE a.owner_id = ? AND a.id <= ? AND (? IS NULL OR a.monitor_id = ?)
      AND (? = 'all' OR (a.read_at IS NULL) = (? = 'unread'))
    ORDER BY a.id DESC LIMIT ?`);
  const unread = db.prepare('SELECT COUNT(*) AS total FROM alerts WHERE owner_id = ? AND read_at IS NULL');
  const updateAlert = db.prepare(`UPDATE alerts SET read_at = CASE WHEN ? THEN COALESCE(read_at, ?) ELSE NULL END
    WHERE owner_id = ? AND id = ?`);

  function period(owner: string): Period {
    return accountPeriod.get(owner)?.period === '7d' ? '7d' : '24h';
  }

  function unreadCount(owner: string) {
    return Number(unread.get(owner)?.total ?? 0);
  }

  return {
    period,
    unreadCount,
    settings(user: SessionUser) {
      const monitors = (preferences.all(user.id) as unknown as StoredPreference[])
        .map((item) => ({ ...item, outage: Boolean(item.outage), recovery: Boolean(item.recovery) }));
      return { user, period: period(user.id), monitors };
    },
    saveAccount(owner: string, name: string, preferredPeriod: Period) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const user = updateUser.get(name, new Date().toISOString(), owner) as SessionUser | undefined;
        if (user) savePeriod.run(owner, preferredPeriod);
        db.exec('COMMIT');
        return user;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    saveMonitor(owner: string, monitorId: number, outage: boolean, recovery: boolean) {
      return saveMonitor.run(Number(outage), Number(recovery), owner, monitorId).changes > 0;
    },
    alerts(owner: string, { monitorId, state, before }: AlertQuery): AlertsData | undefined {
      const monitors = (alertMonitors.all(owner, owner) as unknown as StoredMonitor[])
        .map((item) => ({ ...item, active: Boolean(item.active) }));
      if (monitorId !== undefined && !monitors.some(({ id }) => id === monitorId)) return;
      const selected = monitorId ?? null;
      const rows = alerts.all(owner, before ? before - 1 : Number.MAX_SAFE_INTEGER, selected, selected,
        state, state, alertPageSize + 1) as unknown as StoredAlert[];
      const page = rows.slice(0, alertPageSize).map((row) => ({ ...row, monitorActive: Boolean(row.monitorActive) }));
      return {
        alerts: page, monitors, unreadCount: unreadCount(owner),
        next: rows.length > alertPageSize ? page.at(-1)!.id : null,
      };
    },
    markAlert(owner: string, id: number, read: boolean) {
      return updateAlert.run(Number(read), Date.now(), owner, id).changes > 0;
    },
  };
}
