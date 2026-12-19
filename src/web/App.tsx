import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { Activity, ArrowDownRight, ArrowRight, BellRing, ChevronRight, CircleCheck, FlaskConical, LayoutGrid, LogOut, Plus, Server, X } from 'lucide-react';
import type { Monitor, MonitorSummary, Period, SessionUser } from '../shared/contracts.ts';
import type { DataSource } from './api.ts';
import { Brand } from './Brand.tsx';
import { ErrorMessage } from './ErrorMessage.tsx';
import { checkDetail, format } from './format.ts';
import { IncidentsPage } from './Incidents.tsx';
import { MonitorPage } from './MonitorPage.tsx';
import { Monitors } from './Monitors.tsx';
import { LatencyChart, Metrics, MonitorHealth, PeriodPicker, StateMessage } from './Visuals.tsx';

export type MonitorDialog = { kind: 'create' } | { kind: 'remove'; monitor: Monitor };
type Account = { user: SessionUser; onLogout: () => Promise<void> };
interface Management extends Account {
  verifyMonitor: (id: number) => Promise<void>;
  renderDialog: (dialog: MonitorDialog, close: () => void, done: (message: string) => void) => ReactNode;
}

const destinations = [
  { href: '#/', label: 'Visão geral', icon: LayoutGrid },
  { href: '#/monitores', label: 'Monitores', icon: Server },
  { href: '#/incidentes', label: 'Incidentes', icon: BellRing },
] as const;
type Destination = typeof destinations[number];

const subscribeRoute = (change: () => void) => {
  window.addEventListener('hashchange', change);
  return () => window.removeEventListener('hashchange', change);
};
const currentHash = () => window.location.hash.slice(1);

function AppHeader({ account, destination, detail }: {
  account?: Account; destination: Destination; detail: boolean;
}) {
  return <header className="app-header">
    <div className="sidebar">
      <div className="sidebar-brand"><Brand href="#/" label="PulseWatch, visão geral" /></div>
      <nav className="workspace-nav" aria-label="Navegação principal">
        {destinations.map(({ href, label, icon: Icon }) => <a key={href} href={href}
          aria-current={destination.href === href ? (detail ? 'location' : 'page') : undefined}>
          <Icon size={18} aria-hidden="true" /><span>{label}</span>
        </a>)}
      </nav>
      <div className="sidebar-footer">Cada verificação importa.</div>
    </div>
    <div className="topbar">
      <div className="topbar-inner">
        <div className="mobile-brand"><Brand href="#/" label="PulseWatch, visão geral" /></div>
        <div className="breadcrumb"><Activity size={16} aria-hidden="true" /><span>Monitoramento</span>
          <ChevronRight size={13} aria-hidden="true" /><span>{destination.label}</span>
          {detail && <><ChevronRight size={13} aria-hidden="true" /><span>Detalhes</span></>}
        </div>
        {account ? <AccountControl {...account} /> : <div className="demo-context">
          <FlaskConical size={15} aria-hidden="true" /><div>
            <strong>Dados demonstrativos simulados</strong><span>Somente leitura</span>
          </div>
        </div>}
      </div>
    </div>
  </header>;
}

function AccountControl({ user, onLogout }: Account) {
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  async function logout() {
    setLoggingOut(true);
    setLogoutError('');
    try { await onLogout(); }
    catch { setLogoutError('Não foi possível sair da conta.'); }
    finally { setLoggingOut(false); }
  }

  return <div className="account-control">
    <div className="account-identity"><strong title={user.name}>{user.name}</strong><span title={user.email}>{user.email}</span></div>
    <button type="button" className="icon-button" aria-label="Sair da conta" title="Sair da conta" disabled={loggingOut} onClick={() => void logout()}>
      <LogOut size={17} />
    </button>
    {logoutError && <span role="alert" className="logout-error">{logoutError}</span>}
  </div>;
}

function OutageNotice({ monitors }: { monitors: MonitorSummary[] }) {
  const down = monitors.filter(({ latest }) => latest?.status === 'down');
  const first = down[0];
  if (!first) return null;
  return <a className="outage-notice" href={down.length === 1 ? `#/monitores/${first.id}` : '#/incidentes'}>
    <span className="outage-icon"><ArrowDownRight size={21} aria-hidden="true" /></span>
    <div className="outage-summary">
      <strong>{down.length === 1 ? `${first.name} está indisponível` : `${format.number(down.length)} monitores indisponíveis`}</strong>
      <span>{down.length === 1 && first.latest ? checkDetail(first.latest) : 'Último resultado das verificações'}</span>
    </div>
    <span className="outage-link">{down.length === 1 ? 'Ver monitor' : 'Ver incidentes'} <ArrowRight size={16} aria-hidden="true" /></span>
  </a>;
}

export function App({ source, account }: { source: DataSource; account?: Management }) {
  const readOnly = !account;
  const [period, setPeriod] = useState<Period>(readOnly ? '7d' : '24h');
  const [dialog, setDialog] = useState<MonitorDialog | null>(null);
  const [notice, setNotice] = useState('');
  const hash = useSyncExternalStore(subscribeRoute, currentHash);
  const detail = hash.startsWith('/monitores/');
  const monitorId = Number(/^\/monitores\/([1-9]\d*)$/.exec(hash)?.[1]);
  const destination = hash === '/incidentes' ? destinations[2] : detail || hash === '/monitores' ? destinations[1] : destinations[0];
  const overview = destination === destinations[0];
  const incidents = destination === destinations[2];
  const { data, previous, error, refresh } = source.useDashboard(period, !detail);
  const dashboard = data ?? previous;
  const interval = !readOnly && dashboard ? format.interval(dashboard.intervalMs) : undefined;
  const main = useRef<HTMLElement>(null);
  const route = detail ? hash : destination.href;
  const previousRoute = useRef(route);
  useEffect(() => {
    if (previousRoute.current !== route) {
      main.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
      previousRoute.current = route;
    }
  }, [route]);
  const add = () => { setNotice(''); setDialog({ kind: 'create' }); };
  const close = () => setDialog(null);

  function done(message: string) {
    close();
    refresh();
    setNotice(message);
  }

  const emptyOverview = overview && dashboard?.monitors.length === 0;
  const monitorPanel = <Monitors monitors={dashboard?.monitors} error={Boolean(error)}
    overview={overview} onAdd={account && add}
    onRemove={account && ((monitor) => setDialog({ kind: 'remove', monitor }))} />;

  return <div className="app-shell">
    <button type="button" className="skip-control" onClick={() => main.current?.focus()}>Ir ao conteúdo</button>
    <AppHeader account={account} destination={destination} detail={detail} />
    <main ref={main} id="conteudo" className="workspace" tabIndex={-1}>
      {detail ? (Number.isSafeInteger(monitorId)
        ? <MonitorPage key={monitorId} id={monitorId} source={source} period={period} onPeriodChange={setPeriod}
          verifyMonitor={account?.verifyMonitor} />
        : <section className="detail-missing"><h1>Monitor não encontrado</h1><StateMessage>
          <a className="text-button" href="#/">Voltar à visão geral</a>
        </StateMessage></section>)
        : <>
        <header className={readOnly && overview ? "page-heading overview-demo" : "page-heading"}>
          <div><h1>{destination.label}</h1>
            <p>{overview ? 'Disponibilidade e tempo de resposta dos seus serviços.'
              : incidents ? 'Acompanhe falhas e recuperações por monitor.'
              : 'Status e última verificação de cada endereço monitorado.'}</p></div>
          <div className="page-controls">
            {overview && <PeriodPicker period={period} onChange={setPeriod} />}
            {!incidents && account && <button type="button" className="button primary" onClick={add}><Plus size={17} /> Adicionar monitor</button>}
          </div>
        </header>
        {error && <ErrorMessage message={error} retry={refresh} />}
        {emptyOverview && monitorPanel}
        {overview && <>
          {dashboard && <OutageNotice monitors={dashboard.monitors} />}
          <Metrics data={data} monitorCount={dashboard?.monitors.length} />
          <section className="performance" aria-label="Desempenho">
            <div className="telemetry">
              <LatencyChart key={period} data={data} period={period} loading={!data && !error} unavailable={Boolean(error && !data)} />
              <MonitorHealth monitors={dashboard?.monitors} />
            </div>
          </section>
        </>}
        {incidents ? <IncidentsPage source={source} monitors={dashboard?.monitors} period={period}
          onPeriodChange={setPeriod} unavailable={Boolean(error)} /> : !emptyOverview && monitorPanel}
        {dashboard && !incidents && <footer className="dashboard-meta">
          {interval && <span>Verificação a cada {interval}</span>}
          <p>{readOnly ? 'Fim do período simulado em ' : 'Dados consultados às '}
            <time dateTime={new Date(dashboard.generatedAt).toISOString()}>
              {readOnly ? format.dateTime(dashboard.generatedAt) : format.time(dashboard.generatedAt)}
            </time>
          </p>
        </footer>}
      </>}
    </main>
    {dialog && account?.renderDialog(dialog, close, done)}
    {notice && <div className="toast" role="status"><CircleCheck size={19} /><span>{notice}</span>
      <button type="button" className="icon-button" aria-label="Dispensar mensagem" onClick={() => setNotice('')}><X size={17} /></button></div>}
  </div>;
}
