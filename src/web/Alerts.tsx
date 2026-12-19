import { useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BellRing, Check, CircleAlert, CircleCheck, MailOpen } from 'lucide-react';
import type { Alert, AlertReadFilter } from '../shared/contracts.ts';
import type { DataSource } from './api.ts';
import { ErrorMessage } from './ErrorMessage.tsx';
import { format } from './format.ts';
import { DateTime, StateMessage } from './Visuals.tsx';

const filters: { value: AlertReadFilter; label: string }[] = [
  { value: 'all', label: 'Todos' }, { value: 'unread', label: 'Não lidos' }, { value: 'read', label: 'Lidos' },
];

function AlertRow({ alert, busy, onRead }: {
  alert: Alert; busy: boolean; onRead?: (alert: Alert) => void;
}) {
  const { kind, monitorName, monitorId, monitorActive, occurredAt, readAt } = alert;
  const eventId = useId();
  const outage = kind === 'outage';
  const Icon = outage ? CircleAlert : CircleCheck;
  return <li className={`alert-row${readAt === null ? ' alert-unread' : ''}`}>
    <span className={`alert-event-icon ${kind}`}><Icon size={20} aria-hidden="true" /></span>
    <div className="alert-event" id={eventId}>
      <div className="alert-event-title">
        <strong>{outage ? 'Indisponibilidade' : 'Recuperação'}</strong>
        {readAt === null && <span className="unread-pill">Não lido</span>}
      </div>
      {monitorActive ? <a href={`#/monitores/${monitorId}`} className="alert-monitor-link">{monitorName}</a>
        : <span>{monitorName} <small>· removido</small></span>}
    </div>
    <div className="alert-row-end">
      <DateTime value={occurredAt} />
      {onRead && <button type="button" className="text-button alert-read-action" aria-disabled={busy}
        onClick={() => { if (!busy) onRead(alert); }} aria-describedby={eventId} aria-label={readAt === null ? 'Marcar como lido' : 'Marcar como não lido'}>
        {readAt === null ? <Check size={16} /> : <MailOpen size={16} />}
        {readAt === null ? 'Marcar como lido' : 'Marcar como não lido'}
      </button>}
      {!onRead && readAt !== null && <span className="alert-read-label"><Check size={14} aria-hidden="true" /> Lido</span>}
    </div>
  </li>;
}

export function AlertsPage({ source, markAlert }: {
  source: DataSource; markAlert?: (id: number, read: boolean) => Promise<void>;
}) {
  const [state, setState] = useState<AlertReadFilter>('all');
  const [monitorId, setMonitorId] = useState<number>();
  const [cursors, setCursors] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const filtersRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<HTMLHeadingElement>(null);
  const { data, previous, error, refresh } = source.useAlerts({ state, monitorId, before: cursors.at(-1) });
  const summary = data ?? previous;

  function changeState(value: AlertReadFilter) {
    setState(value);
    setCursors([]);
    setNotice('');
    setActionError('');
  }

  async function changeRead(alert: Alert) {
    if (!markAlert) return;
    const read = alert.readAt === null;
    setSaving(true);
    setActionError('');
    setNotice('');
    try {
      await markAlert(alert.id, read);
      refresh();
      setNotice(read ? 'Alerta marcado como lido.' : 'Alerta marcado como não lido.');
      if (state !== 'all') filtersRef.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function movePage(next: number[]) {
    setCursors(next);
    setNotice('');
    setActionError('');
    historyRef.current?.focus();
  }

  return <div className="alerts-page">
    <div className="alerts-controls">
      <div ref={filtersRef} className="segmented" role="group" aria-label="Estado de leitura">
        {filters.map(({ value, label }) => <button key={value} type="button" aria-pressed={state === value}
          onClick={() => changeState(value)}>{label}</button>)}
      </div>
      <label className="select-control alerts-monitor-filter">Monitor
        <select value={monitorId ?? ''} onChange={(event) => {
          setMonitorId(event.target.value ? Number(event.target.value) : undefined);
          setCursors([]);
          setNotice('');
          setActionError('');
        }}>
          <option value="">Todos os monitores</option>
          {monitorId !== undefined && !summary?.monitors.some(({ id }) => id === monitorId)
            && <option value={monitorId}>Monitor indisponível</option>}
          {summary?.monitors.map(({ id, name, active }) =>
            <option key={id} value={id}>{name}{active ? '' : ' (removido)'}</option>)}
        </select>
      </label>
    </div>
    {error && <ErrorMessage message={error} retry={refresh} />}
    {actionError && <ErrorMessage message={actionError} />}
    <section className="panel" aria-labelledby="alert-history">
      <div className="panel-heading">
        <h2 id="alert-history" tabIndex={-1} ref={historyRef}>Histórico de alertas</h2>
        {summary && <span className="alerts-summary">{format.number(summary.unreadCount)} {summary.unreadCount === 1 ? 'não lido' : 'não lidos'} na conta</span>}
      </div>
      {notice && <p className="form-feedback alert-feedback" role="status">{notice}</p>}
      {data?.alerts.length ? <ul className="alert-list">
        {data.alerts.map((alert) => <AlertRow key={alert.id} alert={alert} busy={saving} onRead={markAlert && changeRead} />)}
      </ul> : <StateMessage loading={!data && !error} icon={<BellRing size={22} />}>
        <strong>{error ? 'Histórico indisponível' : !data ? 'Carregando alertas…'
          : state !== 'all' || monitorId !== undefined ? 'Nenhum alerta com estes filtros' : 'Nenhum alerta registrado'}</strong>
        {data && state === 'all' && monitorId === undefined && <p>Os eventos habilitados em Configurações aparecem aqui.</p>}
      </StateMessage>}
      {(cursors.length > 0 || data?.next != null) && <div className="alerts-pagination">
        <button className="button secondary" type="button" disabled={!cursors.length}
          onClick={() => movePage(cursors.slice(0, -1))}><ArrowLeft size={16} /> Anterior</button>
        <button className="button secondary" type="button" disabled={data?.next == null}
          onClick={() => { if (data?.next != null) movePage([...cursors, data.next]); }}>
          Próxima <ArrowRight size={16} /></button>
      </div>}
    </section>
  </div>;
}
