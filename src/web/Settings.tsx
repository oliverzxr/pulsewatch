import { useState } from 'react';
import type { FormEvent } from 'react';
import { BellRing, CircleCheck, CircleMinus, UserRound } from 'lucide-react';
import type { MonitorAlertPreference, Period, SettingsData } from '../shared/contracts.ts';
import type { DataSource } from './api.ts';
import { ErrorMessage } from './ErrorMessage.tsx';
import { StateMessage } from './Visuals.tsx';

export type SavedAccount = Pick<SettingsData, 'user' | 'period'>;

export interface SettingsActions {
  saveAccount: (name: string, period: Period) => Promise<SavedAccount>;
  saveMonitor: (id: number, outage: boolean, recovery: boolean) => Promise<void>;
}

const periodLabels: Record<Period, string> = { '24h': '24 horas', '7d': '7 dias' };

function AccountSettings({ data, save, onSaved }: {
  data: SettingsData; save?: SettingsActions['saveAccount']; onSaved: (saved: SavedAccount) => void;
}) {
  const [name, setName] = useState(data.user.name);
  const [period, setPeriod] = useState(data.period);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!save) return;
    setBusy(true);
    setError('');
    try {
      const saved = await save(name, period);
      setName(saved.user.name);
      onSaved(saved);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel settings-panel" aria-labelledby="account-settings-title">
    <div className="panel-heading"><div className="settings-title">
      <UserRound size={19} aria-hidden="true" /><h2 id="account-settings-title">Conta</h2>
    </div></div>
    {save ? <form className="monitor-form account-settings-form" onSubmit={submit}>
      <label>Nome de exibição<input autoComplete="name" required minLength={2} maxLength={80} disabled={busy} value={name}
        onChange={(event) => setName(event.target.value)} /></label>
      <div className="account-email"><span>E-mail da conta</span><p>{data.user.email}</p></div>
      <label className="select-control">Período ao abrir o painel
        <select disabled={busy} value={period} onChange={(event) => setPeriod(event.target.value === '7d' ? '7d' : '24h')}>
          <option value="24h">{periodLabels['24h']}</option><option value="7d">{periodLabels['7d']}</option>
        </select>
      </label>
      {error && <ErrorMessage message={error} />}
      <button className="button primary" type="submit" disabled={busy}>{busy ? 'Salvando…' : 'Salvar conta'}</button>
    </form> : <dl className="account-preview">
      <div><dt>Nome de exibição</dt><dd>{data.user.name}</dd></div>
      <div><dt>E-mail da conta</dt><dd>{data.user.email}</dd></div>
      <div><dt>Período ao abrir o painel</dt><dd>{periodLabels[data.period]}</dd></div>
    </dl>}
  </section>;
}

function PreferenceStatus({ enabled, label }: { enabled: boolean; label: string }) {
  const Icon = enabled ? CircleCheck : CircleMinus;
  return <div className="preference-value"><span>{label}</span>
    <strong><Icon size={15} aria-hidden="true" />{enabled ? 'Ativado' : 'Desativado'}</strong>
  </div>;
}

function MonitorPreference({ item, save, onSaved }: {
  item: MonitorAlertPreference; save?: SettingsActions['saveMonitor']; onSaved: (name: string) => void;
}) {
  const [outage, setOutage] = useState(item.outage);
  const [recovery, setRecovery] = useState(item.recovery);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!save) return;
    setBusy(true);
    setError('');
    try {
      await save(item.id, outage, recovery);
      onSaved(item.name);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <li className="preference-row">
    <h3 id={`preference-${item.id}`}>{item.name}</h3>
    {save ? <form className="preference-form" aria-labelledby={`preference-${item.id}`} onSubmit={submit}>
      <label><input type="checkbox" disabled={busy} checked={outage} onChange={(event) => setOutage(event.target.checked)} /> Indisponibilidade</label>
      <label><input type="checkbox" disabled={busy} checked={recovery} onChange={(event) => setRecovery(event.target.checked)} /> Recuperação</label>
      <button className="button secondary" type="submit" disabled={busy}
        aria-label={`Salvar alertas de ${item.name}`}>{busy ? 'Salvando…' : 'Salvar'}</button>
      {error && <ErrorMessage message={error} />}
    </form> : <div className="preference-form">
      <PreferenceStatus enabled={outage} label="Indisponibilidade" />
      <PreferenceStatus enabled={recovery} label="Recuperação" />
    </div>}
  </li>;
}

export function SettingsPage({ source, actions, onAccountSaved }: {
  source: DataSource; actions?: SettingsActions; onAccountSaved: (saved: SavedAccount) => void;
}) {
  const { data, error, refresh } = source.useSettings();
  const [notice, setNotice] = useState('');
  if (error && !data) return <ErrorMessage message={error} retry={refresh} />;
  if (!data) return <div className="panel"><StateMessage loading>Carregando configurações…</StateMessage></div>;

  return <div className="settings-page">
    {error && <ErrorMessage message={error} retry={refresh} />}
    {notice && <p className="form-feedback" role="status"><CircleCheck size={16} aria-hidden="true" /> {notice}</p>}
    <AccountSettings data={data} save={actions?.saveAccount} onSaved={(saved) => {
      setNotice('Preferências da conta salvas.');
      onAccountSaved(saved);
    }} />
    <section className="panel settings-panel" aria-labelledby="notification-settings-title">
      <div className="panel-heading">
        <div><div className="settings-title"><BellRing size={19} aria-hidden="true" />
          <h2 id="notification-settings-title">Notificações internas</h2></div>
          <p>{actions ? 'Escolha quais eventos de cada monitor entram no histórico de alertas.'
            : 'Eventos que geram alertas nesta demonstração.'}</p></div>
      </div>
      {data.monitors.length ? <ul className="preference-list">
        {data.monitors.map((monitor) => <MonitorPreference key={monitor.id}
          item={monitor} save={actions?.saveMonitor} onSaved={(name) => setNotice(`Preferências salvas para ${name}.`)} />)}
      </ul> : <StateMessage icon={<BellRing size={22} />}>
        <strong>Nenhum monitor cadastrado</strong><a href="#/monitores" className="text-button">Ir para monitores</a>
      </StateMessage>}
    </section>
  </div>;
}
