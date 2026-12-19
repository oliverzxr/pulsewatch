import { useState } from 'react';
import { ArrowLeft, Clock3, ListChecks, RotateCw } from 'lucide-react';
import type { Check, Period } from '../shared/contracts.ts';
import type { DataSource } from './api.ts';
import { ErrorMessage } from './ErrorMessage.tsx';
import { checkDetail, format } from './format.ts';
import { IncidentHistory } from './Incidents.tsx';
import { DateTime, LatencyChart, Metric, PeriodPicker, StateMessage, Status } from './Visuals.tsx';

function CheckHistory({ checks }: { checks: Check[] }) {
  return <section className="panel detail-panel" aria-labelledby="checks-title">
    <div className="panel-heading"><div><h2 id="checks-title">Histórico de verificações</h2><p>Até 100 resultados recentes</p></div></div>
    {checks.length ? <div className="history-scroll" tabIndex={0} role="region" aria-label="Lista de verificações">
      <table className="history-table checks-table">
        <thead><tr><th scope="col">Data e hora</th><th scope="col">Estado</th><th scope="col">Resultado</th><th scope="col">Latência</th></tr></thead>
        <tbody>{checks.map((entry) => <tr key={entry.id}><td><DateTime value={entry.checkedAt} /></td>
          <td><Status status={entry.status} /></td><td>{checkDetail(entry)}</td><td>{format.latency(entry.responseMs)}</td></tr>)}</tbody>
      </table>
    </div> : <StateMessage icon={<ListChecks size={22} />}>Aguardando a primeira verificação.</StateMessage>}
  </section>;
}

export function MonitorPage({ id, source, period, onPeriodChange, verifyMonitor }: {
  id: number; source: DataSource; period: Period; onPeriodChange: (period: Period) => void;
  verifyMonitor?: (id: number) => Promise<void>;
}) {
  const { data, previous, error, refresh } = source.useMonitor(id, period);
  const [starting, setStarting] = useState(false);
  const [actionError, setActionError] = useState('');
  const current = data ?? (!error ? previous : undefined);
  const monitor = current?.monitor;
  const metrics = data?.metrics;

  async function verify(run: (id: number) => Promise<void>) {
    setStarting(true);
    setActionError('');
    try {
      await run(id);
      refresh();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setStarting(false);
    }
  }

  return <div className="monitor-detail">
    <a className="text-button detail-back" href="#/"><ArrowLeft size={16} /> Voltar à visão geral</a>
    <header className="page-heading detail-header">
      <div className="detail-identity"><h1>{monitor?.name ?? 'Detalhes do monitor'}</h1>
        {monitor && <p className="detail-url">{monitor.url}</p>}</div>
      {monitor && <div className="detail-actions">
        <Status status={monitor.latest?.status} checking={monitor.checking || starting} />
        {verifyMonitor && <button className="button secondary" type="button" disabled={starting || monitor.checking} onClick={() => void verify(verifyMonitor)}>
          <RotateCw size={16} />{starting || monitor.checking ? 'Verificando…' : 'Verificar agora'}
        </button>}
      </div>}
    </header>
    {current && <dl className="detail-meta">
      <div><dt>Última verificação</dt><dd>{current.monitor.latest ? <DateTime value={current.monitor.latest.checkedAt} /> : '—'}</dd></div>
      <div><dt>Resultado</dt><dd>{current.monitor.latest ? checkDetail(current.monitor.latest) : '—'}</dd></div>
      <div><dt>Intervalo</dt><dd>{format.interval(current.intervalMs)}</dd></div>
      <div><dt>Criado em</dt><dd><DateTime value={current.monitor.createdAt} /></dd></div>
    </dl>}
    {error && <ErrorMessage message={error} retry={refresh} />}
    {actionError && <ErrorMessage message={actionError} />}
    {!monitor && !error && <div className="panel"><StateMessage loading>Carregando monitor…</StateMessage></div>}
    {monitor && <section className="detail-performance" aria-labelledby="monitor-telemetry">
      <div className="panel-heading performance-heading"><h2 id="monitor-telemetry">Desempenho</h2>
        <PeriodPicker period={period} onChange={onPeriodChange} /></div>
      <dl className="metrics detail-metrics" aria-label="Indicadores do monitor">
        <Metric label="Disponibilidade" value={metrics ? format.percent(metrics.up, metrics.total) : '—'} />
        <Metric label="Latência média" value={metrics?.responseMs == null ? '—' : <>{format.number(metrics.responseMs)} <small>ms</small></>} />
        <Metric label="Verificações" value={metrics ? format.number(metrics.total) : '—'} />
        <Metric label="Incidentes" value={data ? format.number(data.incidents.length) : '—'} />
      </dl>
      <LatencyChart key={period} data={data} period={period} loading={!data && !error} unavailable={Boolean(error && !data)} />
    </section>}
    {data && <div className="detail-history"><IncidentHistory compact incidents={data.incidents} now={data.generatedAt} /><CheckHistory checks={data.checks} /></div>}
    {!data && current && !error && <div role="status" className="dashboard-meta"><Clock3 size={14} /> Atualizando o período selecionado…</div>}
  </div>;
}
