import { useState } from 'react';
import { BellRing, CircleCheck, Clock3 } from 'lucide-react';
import type { Incident, MonitorSummary, Period } from '../shared/contracts.ts';
import type { DataSource } from './api.ts';
import { ErrorMessage } from './ErrorMessage.tsx';
import { format } from './format.ts';
import { DateTime, PeriodPicker, StateMessage } from './Visuals.tsx';

export function IncidentHistory({ incidents, now, compact = false }: { incidents: Incident[]; now: number; compact?: boolean }) {
  return <section className="panel detail-panel" aria-labelledby="incidents-title">
    <div className="panel-heading"><div><h2 id="incidents-title">{compact ? 'Incidentes' : 'Histórico de incidentes'}</h2>
      <p>Da primeira falha até a primeira resposta disponível</p></div></div>
    {incidents.length ? <div className="history-scroll" tabIndex={0} role="region" aria-label="Lista de incidentes">
      <table className="history-table incident-table">
        <thead><tr><th scope="col">Início</th><th scope="col">Duração</th><th scope="col">Recuperação</th></tr></thead>
        <tbody>{incidents.map(({ startedAt, recoveredAt }) => <tr key={startedAt} className={recoveredAt === null ? 'open-incident-row' : undefined}>
          <td><DateTime value={startedAt} /></td>
          <td>{format.duration((recoveredAt ?? now) - startedAt)}</td>
          <td>{recoveredAt !== null ? <span className="incident-closed"><CircleCheck size={14} aria-hidden="true" />
            <DateTime value={recoveredAt} /></span> : <span className="incident-open"><Clock3 size={14} aria-hidden="true" /> Em andamento</span>}</td>
        </tr>)}</tbody>
      </table>
    </div> : <StateMessage icon={<BellRing size={22} />}>Nenhum incidente registrado no período.</StateMessage>}
  </section>;
}

function SelectedIncidents({ source, id, period }: { source: DataSource; id: number; period: Period }) {
  const { data, error, refresh } = source.useMonitor(id, period);
  if (error) return <ErrorMessage message={error} retry={refresh} />;
  if (!data) return <div className="panel"><StateMessage loading>Carregando incidentes…</StateMessage></div>;
  return <IncidentHistory incidents={data.incidents} now={data.generatedAt} />;
}

export function IncidentsPage({ source, monitors, period, onPeriodChange, unavailable }: {
  source: DataSource; monitors?: MonitorSummary[]; period: Period; onPeriodChange: (period: Period) => void; unavailable: boolean;
}) {
  const [selection, setSelection] = useState<number>();
  if (unavailable && !monitors) return null;
  if (!monitors?.length) return <div className="panel"><StateMessage loading={!monitors} icon={<BellRing size={22} />}>
    {monitors ? 'Adicione um monitor para acompanhar incidentes.' : 'Carregando monitores…'}
  </StateMessage></div>;

  const monitor = monitors.find(({ id }) => id === selection)
    ?? monitors.find(({ latest }) => latest?.status === 'down')
    ?? monitors[0];

  return <div className="incidents-page">
    <div className="incidents-controls">
      <label className="select-control">Monitor
        <select value={monitor.id} onChange={(event) => setSelection(Number(event.target.value))}>
          {monitors.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <PeriodPicker period={period} onChange={onPeriodChange} />
    </div>
    <SelectedIncidents key={monitor.id} source={source} id={monitor.id} period={period} />
  </div>;
}
