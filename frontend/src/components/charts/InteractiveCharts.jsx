import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  ComposedChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { EmptyState } from '../feedback/EmptyState';

export const CHART_PALETTE = [
  '#4F46E5', // indigo-600
  '#10B981', // emerald-500
  '#3B82F6', // blue-500
  '#F59E0B', // amber-500
  '#8B5CF6', // violet-500
  '#06B6D4', // cyan-500
  '#F43F5E', // rose-500
  '#64748B', // slate-500
];

function CustomTooltip({ active, payload, label, valueFormatter }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white/95 backdrop-blur-xs px-3.5 py-2.5 shadow-lg text-xs">
      {label !== undefined && label !== '' && (
        <p className="font-semibold text-slate-900 mb-1.5 border-b border-slate-100 pb-1">
          {String(label).replace(/_/g, ' ')}
        </p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={`${entry.dataKey}-${idx}`} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || entry.payload?.fill || '#4F46E5' }}
              />
              {entry.name || entry.dataKey}
            </span>
            <span className="font-bold text-slate-900 tabular-nums">
              {valueFormatter ? valueFormatter(entry.value, entry.dataKey, entry.payload) : entry.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function fillDateSeries(data = [], xKey = 'date', yKey = 'count', days = 14) {
  const byDate = new Map();
  let latest = new Date();
  latest.setHours(0, 0, 0, 0);

  for (const row of data) {
    const raw = String(row?.[xKey] || '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      byDate.set(raw, Number(row?.[yKey] || 0));
      const [y, m, d] = raw.split('-').map(Number);
      const parsed = new Date(y, m - 1, d);
      if (!Number.isNaN(parsed.getTime()) && parsed > latest) {
        latest = parsed;
      }
    }
  }

  const filled = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const dt = new Date(latest);
    dt.setDate(latest.getDate() - i);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    const key = `${yyyy}-${mm}-${dd}`;
    filled.push({
      [xKey]: key,
      [yKey]: byDate.has(key) ? byDate.get(key) : 0,
    });
  }
  return filled;
}

function formatCompactNumber(val) {
  const num = Number(val || 0);
  if (Math.abs(num) >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (Math.abs(num) >= 1_000) return `${(num / 1_000).toFixed(num % 1000 === 0 ? 0 : 1)}k`;
  return String(num);
}

/**
 * Interactive gradient Area Chart for daily/monthly trends.
 * Automatically falls back to a clean bar chart when only 1 data point exists
 * so it never displays a lone floating dot.
 */
export function InteractiveAreaChart({
  data = [],
  xKey = 'date',
  yKey = 'count',
  label = 'Volume',
  color = '#4F46E5',
  height = 250,
  emptyTitle = 'No trend data yet',
  emptyDescription = 'Metrics will appear automatically as records are created.',
  valueFormatter,
}) {
  if (!data || data.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  if (data.length === 1) {
    return (
      <InteractiveColumnTrendChart
        data={data}
        xKey={xKey}
        yKey={yKey}
        label={label}
        color={color}
        height={height}
        fillDays={/^\d{4}-\d{2}-\d{2}$/.test(String(data[0]?.[xKey] || '')) ? 14 : 0}
        emptyTitle={emptyTitle}
        emptyDescription={emptyDescription}
        valueFormatter={valueFormatter}
      />
    );
  }

  const gradId = `area-grad-${yKey}-${color.replace('#', '')}`;

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={color} stopOpacity={0.28} />
              <stop offset="95%" stopColor={color} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis
            dataKey={xKey}
            tick={{ fontSize: 11, fill: '#64748B' }}
            axisLine={{ stroke: '#E2E8F0' }}
            tickLine={false}
            tickFormatter={(v) => {
              const s = String(v || '');
              return s.length === 10 ? s.slice(5) : s;
            }}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: '#64748B' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<CustomTooltip valueFormatter={valueFormatter} />} />
          <Area
            type="monotone"
            dataKey={yKey}
            name={label}
            stroke={color}
            strokeWidth={2.5}
            fillOpacity={1}
            fill={`url(#${gradId})`}
            activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff', fill: color }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Interactive vertical Column Trend Chart.
 * When fillDays > 0 and xKey contains YYYY-MM-DD dates, missing calendar days
 * are padded with 0 (honest zero counts — never fabricated data).
 */
export function InteractiveColumnTrendChart({
  data = [],
  xKey = 'date',
  yKey = 'count',
  label = 'Leads',
  color = '#4F46E5',
  height = 260,
  fillDays = 14,
  emptyTitle = 'No trend data yet',
  emptyDescription = 'Metrics will appear automatically as records are created.',
  valueFormatter,
}) {
  if (!data || data.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  const isIsoDate = /^\d{4}-\d{2}-\d{2}$/.test(String(data[0]?.[xKey] || ''));
  const chartData = fillDays > 0 && isIsoDate ? fillDateSeries(data, xKey, yKey, fillDays) : data;
  const gradId = `col-grad-${yKey}-${color.replace('#', '')}`;

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.95} />
              <stop offset="100%" stopColor={color} stopOpacity={0.55} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis
            dataKey={xKey}
            tick={{ fontSize: 10, fill: '#64748B' }}
            axisLine={{ stroke: '#E2E8F0' }}
            tickLine={false}
            interval={chartData.length > 10 ? 1 : 0}
            tickFormatter={(v) => {
              const s = String(v || '');
              return s.length === 10 ? s.slice(5) : s;
            }}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: '#64748B' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: '#F1F5F9', opacity: 0.7 }}
            content={<CustomTooltip valueFormatter={valueFormatter} />}
          />
          <Bar
            dataKey={yKey}
            name={label}
            fill={`url(#${gradId})`}
            radius={[6, 6, 0, 0]}
            maxBarSize={28}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Interactive Composed Chart pairing bar values (e.g., Stage Deal Value)
 * with a smooth trend line (e.g., Lead Count) across dual Y-axes.
 */
export function InteractiveComposedChart({
  data = [],
  xKey = 'name',
  barKey = 'totalValue',
  barLabel = 'Value',
  barColor = '#4F46E5',
  colorKey = 'color',
  lineKey = 'count',
  lineLabel = 'Leads',
  lineColor = '#10B981',
  height = 260,
  emptyTitle = 'No data yet',
  emptyDescription = 'Real database metrics will appear here once available.',
  barValueFormatter,
  lineValueFormatter,
}) {
  if (!data || data.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 10, right: 6, left: -4, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis
            dataKey={xKey}
            tick={{ fontSize: 10.5, fill: '#475569' }}
            axisLine={{ stroke: '#E2E8F0' }}
            tickLine={false}
            interval={0}
            tickFormatter={(v) => {
              const s = String(v || '').replace(/_/g, ' ');
              return s.length > 10 ? `${s.slice(0, 9)}…` : s;
            }}
          />
          <YAxis
            yAxisId="left"
            tick={{ fontSize: 10.5, fill: '#64748B' }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => formatCompactNumber(v)}
          />
          <YAxis
            yAxisId="right"
            orientation="right"
            allowDecimals={false}
            width={28}
            tick={{ fontSize: 10.5, fill: '#64748B' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: '#F1F5F9', opacity: 0.65 }}
            content={
              <CustomTooltip
                valueFormatter={(val, key) => {
                  if (key === barKey && barValueFormatter) return barValueFormatter(val);
                  if (key === lineKey && lineValueFormatter) return lineValueFormatter(val);
                  return val;
                }}
              />
            }
          />
          <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} iconType="circle" iconSize={8} />
          <Bar
            yAxisId="left"
            dataKey={barKey}
            name={barLabel}
            fill={barColor}
            radius={[6, 6, 0, 0]}
            maxBarSize={32}
          >
            {data.map((entry, idx) => (
              <Cell
                key={`stage-bar-${idx}`}
                fill={entry[colorKey] || CHART_PALETTE[idx % CHART_PALETTE.length]}
                fillOpacity={0.85}
              />
            ))}
          </Bar>
          <Line
            yAxisId="right"
            type="monotone"
            dataKey={lineKey}
            name={lineLabel}
            stroke={lineColor}
            strokeWidth={2.5}
            dot={{ r: 4, fill: '#fff', stroke: lineColor, strokeWidth: 2 }}
            activeDot={{ r: 6, fill: lineColor, stroke: '#fff', strokeWidth: 2 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Interactive grouped/single Bar Chart supporting multiple series & legends.
 */
export function InteractiveGroupedBarChart({
  data = [],
  xKey = 'name',
  series = [{ key: 'count', label: 'Count', color: '#4F46E5' }],
  height = 260,
  emptyTitle = 'No chart data yet',
  emptyDescription = 'Real database metrics will appear here once available.',
  valueFormatter,
  allowDecimals = false,
}) {
  if (!data || data.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: -8, bottom: 0 }} barGap={6}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis
            dataKey={xKey}
            tick={{ fontSize: 11, fill: '#475569' }}
            axisLine={{ stroke: '#E2E8F0' }}
            tickLine={false}
            interval={0}
            tickFormatter={(v) => {
              const s = String(v || '').replace(/_/g, ' ');
              return s.length > 14 ? `${s.slice(0, 12)}…` : s;
            }}
          />
          <YAxis
            allowDecimals={allowDecimals}
            tick={{ fontSize: 11, fill: '#64748B' }}
            axisLine={false}
            tickLine={false}
            tickFormatter={valueFormatter ? (v) => valueFormatter(v) : undefined}
          />
          <Tooltip
            cursor={{ fill: '#F1F5F9', opacity: 0.7 }}
            content={<CustomTooltip valueFormatter={valueFormatter} />}
          />
          {series.length > 1 && (
            <Legend
              wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
              iconType="circle"
              iconSize={8}
            />
          )}
          {series.map((s) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              fill={s.color}
              radius={[6, 6, 0, 0]}
              maxBarSize={42}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Interactive Horizontal Bar Chart with per-row custom colors (ideal for pipeline stages).
 */
export function InteractiveHorizontalBarChart({
  data = [],
  labelKey = 'name',
  valueKey = 'count',
  colorKey = 'color',
  height = 260,
  emptyTitle = 'No stage data yet',
  valueFormatter,
}) {
  if (!data || data.length === 0) {
    return <EmptyState title={emptyTitle} />;
  }

  return (
    <div className="w-full" style={{ height: Math.max(height, data.length * 36) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 20, left: 8, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
          <YAxis
            type="category"
            dataKey={labelKey}
            width={108}
            tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: '#F1F5F9', opacity: 0.7 }}
            content={<CustomTooltip valueFormatter={valueFormatter} />}
          />
          <Bar dataKey={valueKey} name="Records" radius={[0, 6, 6, 0]} maxBarSize={24}>
            {data.map((entry, idx) => (
              <Cell
                key={`cell-${idx}`}
                fill={entry[colorKey] || CHART_PALETTE[idx % CHART_PALETTE.length]}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Interactive Donut Chart with center total & side breakdown legend.
 */
export function InteractiveDonutChart({
  data = [],
  nameKey = 'name',
  valueKey = 'value',
  colorKey = 'color',
  centerLabel = 'Total',
  height = 240,
  emptyTitle = 'No breakdown data yet',
  valueFormatter,
}) {
  const filtered = (data || []).filter((d) => Number(d[valueKey]) > 0);
  if (filtered.length === 0) {
    return <EmptyState title={emptyTitle} />;
  }

  const total = filtered.reduce((sum, d) => sum + Number(d[valueKey] || 0), 0);

  return (
    <div className="flex flex-col items-center gap-4 w-full">
      <div className="relative w-full max-w-[220px] mx-auto" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={filtered}
              dataKey={valueKey}
              nameKey={nameKey}
              cx="50%"
              cy="50%"
              innerRadius="60%"
              outerRadius="88%"
              paddingAngle={2.5}
              stroke="#fff"
              strokeWidth={2}
            >
              {filtered.map((entry, idx) => (
                <Cell
                  key={`slice-${idx}`}
                  fill={entry[colorKey] || CHART_PALETTE[idx % CHART_PALETTE.length]}
                />
              ))}
            </Pie>
            <Tooltip content={<CustomTooltip valueFormatter={valueFormatter} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold text-slate-900 leading-none tabular-nums">
            {valueFormatter ? valueFormatter(total) : total}
          </span>
          <span className="text-[11px] font-medium text-slate-500 mt-1">{centerLabel}</span>
        </div>
      </div>

      <ul className="w-full grid grid-cols-1 gap-2 pt-2 border-t border-slate-100 text-xs">
        {filtered.map((item, idx) => {
          const val = Number(item[valueKey] || 0);
          const pct = total > 0 ? Math.round((val / total) * 100) : 0;
          const color = item[colorKey] || CHART_PALETTE[idx % CHART_PALETTE.length];
          return (
            <li key={`${item[nameKey]}-${idx}`} className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                <span className="text-slate-700 font-medium capitalize truncate">
                  {String(item[nameKey] || '').replace(/_/g, ' ')}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 tabular-nums">
                <span className="font-bold text-slate-900">
                  {valueFormatter ? valueFormatter(val) : val}
                </span>
                <span className="text-[11px] text-slate-400 w-9 text-right">{pct}%</span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
