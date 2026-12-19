import { useState } from 'react';
import { ArrowRight, Globe2, Plus, Search, Server, Trash2 } from 'lucide-react';
import type { Monitor, MonitorSummary } from '../shared/contracts.ts';
import { checkDetail, format } from './format.ts';
import { StateMessage, Status } from './Visuals.tsx';

export function Monitors({ monitors, error, overview, onAdd, onRemove }: {
  monitors?: MonitorSummary[]; error: boolean; overview: boolean;
  onAdd?: () => void; onRemove?: (monitor: Monitor) => void;
}) {
  const [search, setSearch] = useState('');
  const term = search.trim().toLocaleLowerCase('pt-BR');
  const filtered = monitors?.filter(({ name, url }) => `${name} ${url}`.toLocaleLowerCase('pt-BR').includes(term));
  const sorted = filtered?.toSorted((a, b) => Number(b.latest?.status === 'down') - Number(a.latest?.status === 'down'));
  return <section className="panel monitor-panel" aria-labelledby="monitors-title">
    <div className="panel-heading">
      <h2 id="monitors-title">{overview ? 'Monitores' : 'Lista de monitores'} {monitors && <span className="monitor-count">{monitors.length}</span>}</h2>
      <div className="panel-controls">
        {!!monitors?.length && <label className="monitor-search"><Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Buscar monitores" placeholder="Buscar monitores"
            value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>}
        {overview && !!monitors?.length && <a className="text-button view-monitors" href="#/monitores">
          Ver todos <ArrowRight size={15} aria-hidden="true" />
        </a>}
      </div>
    </div>
    {sorted?.length ? <table className={`monitor-table${onRemove ? '' : ' read-only-table'}`} role="table" aria-labelledby="monitors-title">
      <colgroup><col /><col className="col-status" /><col className="col-result" />
        <col className="col-latency" /><col className="col-time" /><col className="col-actions" /></colgroup>
      <thead role="rowgroup"><tr role="row"><th scope="col">Monitor</th><th scope="col">Estado</th>
        <th scope="col">Resultado</th><th scope="col" className="align-number">Latência</th>
        <th scope="col">Última verificação</th><th scope="col"><span className="sr-only">Ações</span></th></tr></thead>
      <tbody role="rowgroup">{sorted.map((monitor) => <tr key={monitor.id} className="monitor-row" role="row">
        <th className="row-monitor" scope="row" role="rowheader"><div className="monitor-identity">
          <span className="monitor-icon"><Globe2 size={17} aria-hidden="true" /></span><div>
            <a className="monitor-name" href={`#/monitores/${monitor.id}`}>{monitor.name}</a>
            <span className="monitor-url" title={monitor.url}>{monitor.url}</span>
          </div>
        </div></th>
        <td className="row-status" role="cell"><Status status={monitor.latest?.status} checking={monitor.checking} /></td>
        <td className="row-result" role="cell"><span className={monitor.latest?.httpStatus != null ? 'result-code' : undefined}
          title={monitor.latest ? checkDetail(monitor.latest) : undefined}>{monitor.latest ? checkDetail(monitor.latest) : '—'}</span></td>
        <td className="row-latency align-number" role="cell">{format.latency(monitor.latest?.responseMs)}</td>
        <td className="row-time" role="cell">{monitor.latest ? <time dateTime={new Date(monitor.latest.checkedAt).toISOString()}>
          {format.dateTime(monitor.latest.checkedAt)}</time> : '—'}</td>
        <td role="cell" className="row-actions-cell">{onRemove ? <button type="button" className="icon-button delete-button"
          title="Remover monitor" aria-label={`Remover ${monitor.name}`} onClick={() => onRemove(monitor)}><Trash2 size={16} /></button>
          : <ArrowRight className="row-arrow" size={16} aria-hidden="true" />}</td>
      </tr>)}</tbody>
    </table> : <StateMessage icon={<Server size={22} />} loading={!monitors && !error}>
      {!monitors ? <strong>{error ? 'Monitores indisponíveis' : 'Carregando monitores…'}</strong>
        : term ? <><strong>Nenhum monitor encontrado</strong><button type="button" className="text-button" onClick={() => setSearch('')}>Limpar busca</button></>
        : <><strong>Nenhum monitor cadastrado</strong>{onAdd && <><p>Adicione um endereço público para começar.</p>
          <button type="button" className="button secondary" onClick={onAdd}><Plus size={16} /> Adicionar primeiro monitor</button></>}</>}
    </StateMessage>}
  </section>;
}
