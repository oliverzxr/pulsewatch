import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Activity, ChartNoAxesCombined, ChevronLeft, ChevronRight, CircleCheck, CircleMinus, CircleX, Clock3, Gauge, ListChecks, LoaderCircle, Server, ShieldCheck } from 'lucide-react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import type { ChartBucket, MonitorSummary, Period, Telemetry } from '../shared/contracts.ts';
import { format } from './format.ts';

export function DateTime({ value }: { value: number }) {
  return <time dateTime={new Date(value).toISOString()}>{format.dateTime(value)}</time>;
}

export function StateMessage({ children, icon, loading = false }: {
  children: ReactNode; icon?: ReactNode; loading?: boolean;
}) {
  return <div className="state-message" role={loading ? 'status' : undefined}>
    {(loading || icon) && <span className="state-icon" aria-hidden="true">{loading ? <LoaderCircle className="spinner" size={22} /> : icon}</span>}
    <div className="state-copy">{children}</div>
  </div>;
}

const states = {
  up: { icon: CircleCheck, label: 'Disponível' },
  down: { icon: CircleX, label: 'Indisponível' },
  checking: { icon: Activity, label: 'Verificando' },
  pending: { icon: CircleMinus, label: 'Pendente' },
};

export function Status({ status, checking = false }: { status?: 'up' | 'down'; checking?: boolean }) {
  const state = checking ? 'checking' : status ?? 'pending';
  const { icon: Icon, label } = states[state];
  return <span className={`status ${state}`}><Icon size={14} aria-hidden="true" />{label}</span>;
}

export function Metric({ label, value, icon }: { label: string; value: ReactNode; icon?: ReactNode }) {
  return <div className="metric"><dt>{icon}{label}</dt><dd className="metric-value">{value}</dd></div>;
}

export function Metrics({ data, monitorCount }: {
  data?: Telemetry; monitorCount?: number;
}) {
  const metrics = data?.metrics;
  return <dl className="metrics" aria-label="Indicadores de monitoramento">
    <Metric label="Monitores ativos" icon={<Server size={16} aria-hidden="true" />} value={monitorCount ?? '—'} />
    <Metric label="Disponibilidade" icon={<ShieldCheck size={16} aria-hidden="true" />}
      value={metrics ? format.percent(metrics.up, metrics.total) : '—'} />
    <Metric label="Latência média" icon={<Gauge size={16} aria-hidden="true" />}
      value={metrics?.responseMs == null ? '—' : <>{format.number(metrics.responseMs)} <small>ms</small></>} />
    <Metric label="Verificações" icon={<ListChecks size={16} aria-hidden="true" />} value={metrics ? format.number(metrics.total) : '—'} />
  </dl>;
}

export function PeriodPicker({ period, onChange }: { period: Period; onChange: (period: Period) => void }) {
  return <div className="segmented" role="group" aria-label="Período das medições">
    {(['24h', '7d'] as const).map((item) => <button key={item} type="button" aria-pressed={period === item}
      onClick={() => onChange(item)}>{item === '24h' ? '24 horas' : '7 dias'}</button>)}
  </div>;
}

function drawLatency(canvas: HTMLCanvasElement, buckets: ChartBucket[], max: number) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const { clientWidth: width, clientHeight: height } = canvas;
  if (!width || !height) return;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  context.scale(ratio, ratio);
  const x = (index: number) => (index + 0.5) * width / buckets.length;
  const y = (value: number) => height - 3 - (height - 6) * value / max;
  const tokens = getComputedStyle(canvas);
  const ink = tokens.getPropertyValue('--chart-ink').trim();
  context.fillStyle = tokens.getPropertyValue('--chart-fill').trim();
  let first = -1;
  for (let index = 0; index <= buckets.length; index += 1) {
    if (buckets[index]?.responseMs != null) {
      if (first < 0) first = index;
      continue;
    }
    if (first >= 0 && index - first > 1) {
      context.beginPath();
      context.moveTo(x(first), y(0));
      for (let point = first; point < index; point += 1) {
        context.lineTo(x(point), y(buckets[point].responseMs!));
      }
      context.lineTo(x(index - 1), y(0));
      context.closePath();
      context.fill();
    }
    first = -1;
  }

  context.beginPath();
  context.strokeStyle = ink;
  context.lineWidth = 1.85;
  context.lineJoin = 'round';
  let continuous = false;
  buckets.forEach((bucket, index) => {
    if (bucket.responseMs === null) { continuous = false; return; }
    if (continuous) context.lineTo(x(index), y(bucket.responseMs));
    else context.moveTo(x(index), y(bucket.responseMs));
    continuous = true;
  });
  context.stroke();
  context.fillStyle = ink;
  context.strokeStyle = tokens.getPropertyValue('--surface').trim();
  buckets.forEach((bucket, index) => {
    if (bucket.responseMs === null) return;
    context.beginPath();
    context.arc(x(index), y(bucket.responseMs), 2.65, 0, 2 * Math.PI);
    context.fill();
    context.stroke();
  });
}

function bucketLabel(start: number, period: Period) {
  const end = start + (period === '24h' ? 1 : 6) * 3600000;
  return `${format.dateTime(start)} até ${format.dateTime(end)}`;
}

function pointLabel(bucket: ChartBucket, period: Period) {
  return bucketLabel(bucket.start, period) + ', latência média de ' + format.latency(bucket.responseMs);
}

export function LatencyChart({ data, period, loading, unavailable }: {
  data?: Telemetry; period: Period; loading: boolean; unavailable: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const targets = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const [keyboardPoint, setKeyboardPoint] = useState<number | null>(null);
  const [announcedPoint, setAnnouncedPoint] = useState('');
  const chartId = useId();
  const buckets = data?.buckets;
  const values = buckets?.flatMap(({ responseMs }) => responseMs === null ? [] : [responseMs]) ?? [];
  const highest = Math.max(0, ...values);
  const step = highest > 2000 ? 1000 : highest > 400 ? 250 : 50;
  const max = Math.max(step * 4, Math.ceil(highest / (step * 4)) * step * 4);
  const showData = values.length > 0;
  const end = data?.generatedAt ?? Date.now();
  const span = (period === '24h' ? 24 : 168) * 3600000;
  const point = active === null ? undefined : buckets?.[active];
  const pointIndices = buckets?.flatMap(({ responseMs }, index) => responseMs === null ? [] : [index]) ?? [];
  const tabStop = keyboardPoint !== null && pointIndices.includes(keyboardPoint) ? keyboardPoint : pointIndices[0];

  function stepPoint(offset: -1 | 1) {
    const current = keyboardPoint === null ? -1 : pointIndices.indexOf(keyboardPoint);
    const next = current === -1 ? (offset === 1 ? 0 : pointIndices.length - 1) : current + offset;
    const index = pointIndices[next];
    const bucket = buckets?.[index];
    if (!bucket) return;
    setActive(index);
    setKeyboardPoint(index);
    setAnnouncedPoint(pointLabel(bucket, period));
  }

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const current = pointIndices.indexOf(index);
    let next: number;
    switch (event.key) {
      case 'Home': next = 0; break;
      case 'End': next = pointIndices.length - 1; break;
      case 'ArrowLeft': next = Math.max(0, current - 1); break;
      case 'ArrowRight': next = Math.min(pointIndices.length - 1, current + 1); break;
      default: return;
    }
    event.preventDefault();
    targets.current?.querySelector<HTMLButtonElement>(`[data-point="${pointIndices[next]}"]`)?.focus();
  }

  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element || !buckets) return;
    const redraw = () => drawLatency(element, buckets, max);
    const observer = new ResizeObserver(redraw);
    observer.observe(element);
    redraw();
    return () => observer.disconnect();
  }, [buckets, max]);

  return <article className="chart-panel" aria-busy={loading}>
    <div className="telemetry-heading">
      <div><h3 id={chartId}>Tempo de resposta</h3><p>Média das respostas HTTP {period === '24h' ? 'por hora' : 'a cada 6 horas'}</p></div>
      <div className="chart-controls">
        <span className="chart-unit" aria-hidden="true">ms</span>
        {showData && <div className="chart-navigation">
          <button className="icon-button" type="button" aria-label="Medição anterior" onClick={() => stepPoint(-1)}
            aria-disabled={keyboardPoint === pointIndices[0]}><ChevronLeft size={16} aria-hidden="true" /></button>
          <button className="icon-button" type="button" aria-label="Próxima medição" onClick={() => stepPoint(1)}
            aria-disabled={keyboardPoint === pointIndices.at(-1)}><ChevronRight size={16} aria-hidden="true" /></button>
          <span className="sr-only" role="status">{announcedPoint}</span>
        </div>}
      </div>
    </div>
    <div className={showData ? "chart-layout" : "chart-layout chart-without-data"} role="group" aria-labelledby={chartId} aria-describedby={showData ? `${chartId}-keys` : undefined}>
      {showData && <p className="sr-only" id={`${chartId}-keys`}>Use as setas para navegar pelas medições.</p>}
      {showData && <div className="chart-y" aria-hidden="true">
        {[1, 0.75, 0.5, 0.25, 0].map((fraction) => <span key={fraction}>{format.number(fraction * max)}</span>)}
      </div>}
      <div className="chart-plane" onPointerLeave={() => setActive(null)}>
        {showData && <canvas ref={canvas} aria-hidden="true" />}
        {showData ? <div ref={targets} className="chart-targets" style={{ '--columns': buckets?.length } as CSSProperties}>
          {buckets?.map((bucket, index) => bucket.responseMs === null ? <span key={index} onPointerEnter={() => setActive(null)} /> :
            <button type="button" key={index} data-point={index} tabIndex={tabStop === index ? 0 : -1}
              className={active === index ? 'is-active' : undefined}
              onFocus={() => { setActive(index); setKeyboardPoint(index); }} onBlur={() => setActive(null)}
              onKeyDown={(event) => moveFocus(event, index)}
              onPointerEnter={() => setActive(index)} onClick={() => setActive(index)}
              aria-label={pointLabel(bucket, period)} />)}
        </div> : <div className="chart-empty" role={loading ? 'status' : undefined}>
          <span className="chart-empty-icon">{loading ? <LoaderCircle className="spinner" size={20} /> : <ChartNoAxesCombined size={20} />}</span>
          <strong>{loading ? 'Carregando medições' : unavailable ? 'Gráfico indisponível' : 'Sem medições no período'}</strong>
          {!loading && !unavailable && <span>O gráfico aparece quando houver respostas HTTP.</span>}
        </div>}
        {point?.responseMs != null && active !== null && buckets && <div className="chart-tooltip" aria-hidden="true"
          style={{ '--point-x': `${(active + 0.5) / buckets.length * 100}%` } as CSSProperties}>
          <strong>{format.latency(point.responseMs)}</strong><span>{format.dateTime(point.start)} – {format.time(point.start + span / buckets.length)}</span>
        </div>}
      </div>
      {showData && <div className="chart-x" aria-hidden="true">
        {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
          const value = end - span + fraction * span;
          return <span key={fraction}>{period === '24h' ? format.time(value) : format.date(value)}</span>;
        })}
      </div>}
    </div>
    <AvailabilityStrip buckets={buckets} period={period} unavailable={unavailable} />
  </article>;
}

function bucketState({ total, up }: ChartBucket) {
  if (!total) return 'unmeasured';
  if (up === total) return 'available';
  return up ? 'mixed' : 'unavailable';
}

function AvailabilityStrip({ buckets, period, unavailable }: {
  buckets?: ChartBucket[]; period: Period; unavailable: boolean;
}) {
  const hasChecks = !!buckets?.some(({ total }) => total > 0);
  return <div className="availability">
    <div className="availability-heading"><h3>Disponibilidade por faixa</h3>
      <div className="strip-key"><span><i className="available" /> Disponível</span>
        <span><i className="unavailable" /> Falhas</span><span><i className="mixed" /> Parcial</span><span><i className="unmeasured" /> Sem dados</span></div>
    </div>
    <div className="availability-track">
      {hasChecks ? <ol className="health-strip" aria-label="Disponibilidade ao longo do período">
        {buckets?.map((bucket) => {
          const label = `${bucketLabel(bucket.start, period)}, ${bucket.total ? `${bucket.up} de ${bucket.total} disponíveis` : 'sem verificações'}`;
          return <li key={bucket.start} className={bucketState(bucket)} title={label}><span className="sr-only">{label}</span></li>;
        })}
      </ol> : <div className="strip-empty">{buckets ? 'Sem verificações no período'
        : unavailable ? 'Dados do período indisponíveis' : 'Aguardando dados do período'}</div>}
    </div>
  </div>;
}

export function MonitorHealth({ monitors }: { monitors?: MonitorSummary[] }) {
  const total = monitors?.length ?? 0;
  const up = monitors?.filter(({ latest }) => latest?.status === 'up').length ?? 0;
  const down = monitors?.filter(({ latest }) => latest?.status === 'down').length ?? 0;
  const groups = [
    { status: 'up', label: 'Disponíveis', count: up, icon: CircleCheck },
    { status: 'down', label: 'Indisponíveis', count: down, icon: CircleX },
    { status: 'pending', label: 'Pendentes', count: total - up - down, icon: Clock3 },
  ];
  return <aside className="health-panel" aria-labelledby="health-title">
    <div className="telemetry-heading"><div><h3 id="health-title">Estado dos monitores</h3><p>Último resultado por monitor</p></div></div>
    <div className="health-body">
      <div className="health-ratio" aria-hidden="true">
        {groups.filter(({ count }) => count > 0).map(({ status, count }) =>
          <span key={status} className={status} style={{ flexGrow: count }} />)}
      </div>
      <ul className="health-legend">
        {groups.map(({ status, label, count, icon: Icon }) => <li key={status} className={status}>
          <Icon size={16} aria-hidden="true" /><span>{label}</span><strong>{monitors ? count : '—'}</strong>
        </li>)}
      </ul>
    </div>
  </aside>;
}
