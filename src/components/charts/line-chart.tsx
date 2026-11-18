'use client';

import { formatRupiah } from '@/lib/format';
import {
  CartesianGrid,
  Line,
  LineChart as RechartsLineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from 'recharts';

/**
 * Responsive line chart wrapper for report pages.
 *
 * Keeps styling in one place so /page.tsx and laporan/pemasukan share the
 * same look. X-axis displays `xKey` label (caller controls formatting);
 * Y-axis renders compact Rupiah (100k, 1M).
 */

export interface LineChartDatum {
  [key: string]: string | number | null | undefined;
}

interface LineChartProps<T extends LineChartDatum> {
  data: T[];
  xKey: keyof T & string;
  yKey: keyof T & string;
  height?: number;
  ariaLabel?: string;
  yFormatter?: (value: number) => string;
  tooltipLabelFormatter?: (value: string | number, payload: unknown) => string;
  stroke?: string;
  /**
   * Label baris untuk tabel data pendamping (dibaca pembaca layar). Default:
   * nilai `xKey`. Isi bila label sumbu-X ambigu (mis. "Jan" tanpa tahun).
   */
  rowLabel?: (datum: T) => string;
}

const rupiahCompactFormatter = new Intl.NumberFormat('id-ID', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

// Warna mengikuti token tema (terang/gelap) — jangan hard-code hex.
const WARNA_GARIS = 'hsl(var(--foreground))';
const WARNA_GRID = 'hsl(var(--border))';
const WARNA_SUMBU = 'hsl(var(--muted-foreground))';

function defaultYFormatter(value: number): string {
  if (value === 0) return '0';
  return `Rp ${rupiahCompactFormatter.format(value)}`;
}

function ChartTooltip({
  active,
  payload,
  label,
  labelFormatter,
}: TooltipProps<number, string> & {
  labelFormatter?: (value: string | number, payload: unknown) => string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const first = payload[0];
  if (!first) return null;
  const numericValue = typeof first.value === 'number' ? first.value : Number(first.value ?? 0);
  const headerLabel = labelFormatter ? labelFormatter(label ?? '', payload) : String(label ?? '');
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <div className="font-medium">{headerLabel}</div>
      <div className="mt-1 font-mono tabular-nums text-muted-foreground">
        {formatRupiah(numericValue)}
      </div>
    </div>
  );
}

export function LineChart<T extends LineChartDatum>({
  data,
  xKey,
  yKey,
  height = 260,
  ariaLabel = 'Grafik pemasukan',
  yFormatter,
  tooltipLabelFormatter,
  stroke = WARNA_GARIS,
  rowLabel,
}: LineChartProps<T>) {
  const formatter = yFormatter ?? defaultYFormatter;
  return (
    <figure className="m-0">
      <div style={{ width: '100%', height }} role="img" aria-label={ariaLabel}>
        <ResponsiveContainer width="100%" height="100%">
          <RechartsLineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={WARNA_GRID} />
            <XAxis
              dataKey={xKey}
              stroke={WARNA_SUMBU}
              fontSize={12}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              stroke={WARNA_SUMBU}
              fontSize={12}
              tickLine={false}
              axisLine={false}
              tickFormatter={formatter}
              width={88}
            />
            <Tooltip
              cursor={{ stroke: WARNA_SUMBU, strokeWidth: 1 }}
              content={(props) => (
                <ChartTooltip
                  {...(props as TooltipProps<number, string>)}
                  labelFormatter={tooltipLabelFormatter}
                />
              )}
            />
            <Line
              type="monotone"
              dataKey={yKey}
              stroke={stroke}
              strokeWidth={2}
              dot={{ r: 3, fill: stroke }}
              activeDot={{ r: 5 }}
            />
          </RechartsLineChart>
        </ResponsiveContainer>
      </div>
      {/* Alternatif teks untuk pembaca layar: data yang sama dalam bentuk tabel. */}
      <table className="sr-only">
        <caption>{ariaLabel}</caption>
        <thead>
          <tr>
            <th scope="col">Periode</th>
            <th scope="col">Jumlah</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d, i) => (
            <tr key={i}>
              <th scope="row">{rowLabel ? rowLabel(d) : String(d[xKey] ?? '')}</th>
              <td>{formatRupiah(Number(d[yKey] ?? 0))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
