'use client';

import { useEffect, useMemo, useState } from 'react';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { NAMA_BULAN, formatPeriode } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface MonthRangeValue {
  /** Start month, format "YYYY-MM" */
  start: string;
  /** End month (inclusive), format "YYYY-MM" */
  end: string;
}

export interface PeriodCell {
  year: number;
  month: number;
}

export interface MonthRangePickerProps {
  value: MonthRangeValue | null;
  onChange: (value: MonthRangeValue | null) => void;
  /** Earliest year (inclusive). Default: current year - 3. */
  minYear?: number;
  /** Latest year (inclusive). Default: current year + 4. */
  maxYear?: number;
  disabled?: boolean;
  className?: string;
  /** Tombol pintasan rentang (mis. "Tahun ajaran ini", "Sampai tamat"). */
  shortcuts?: Array<{ label: string; value: MonthRangeValue; title?: string }>;
  /** Diteruskan dari FormFieldWrapper; dipasang ke pemilih "Bulan mulai". */
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

/** Nama bulan panjang — satu sumber di `@/lib/format`. */
const MONTH_LABELS = NAMA_BULAN;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function parse(ym: string | undefined): { year: number; month: number } | null {
  if (!ym) return null;
  const match = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return null;
  if (m < 1 || m > 12) return null;
  return { year: y, month: m };
}

function format(year: number, month: number): string {
  return `${year}-${pad2(month)}`;
}

/**
 * Enumerate every period cell (inclusive) covered by a MonthRangeValue.
 * Returns empty array if value is null or invalid.
 */
export function enumerateMonthRange(value: MonthRangeValue | null): PeriodCell[] {
  if (!value) return [];
  const start = parse(value.start);
  const end = parse(value.end);
  if (!start || !end) return [];
  const startIdx = start.year * 12 + (start.month - 1);
  const endIdx = end.year * 12 + (end.month - 1);
  if (endIdx < startIdx) return [];
  const out: PeriodCell[] = [];
  for (let idx = startIdx; idx <= endIdx; idx++) {
    const year = Math.floor(idx / 12);
    const month = (idx % 12) + 1;
    out.push({ year, month });
  }
  return out;
}

/**
 * Count months inclusive between two YYYY-MM strings.
 */
export function countMonthsInRange(value: MonthRangeValue | null): number {
  return enumerateMonthRange(value).length;
}

type Draft = { month: number | null; year: number | null };

function toDraft(ym: string | undefined): Draft {
  const p = parse(ym);
  return p ? { month: p.month, year: p.year } : { month: null, year: null };
}

/**
 * Pemilih rentang bulan (mulai – akhir, inklusif).
 *
 * Tidak ada pengisian otomatis: periode akhir TIDAK diisi sendiri saat
 * periode mulai dipilih, dan akhir yang lebih awal dari mulai TIDAK diubah
 * diam-diam. Selama rentang belum lengkap / tidak valid, `onChange(null)`
 * dipanggil dan alasannya ditampilkan, sehingga form tidak bisa menyimpan
 * rentang yang tidak diniatkan. Jumlah bulan hasil selalu ditampilkan.
 */
export function MonthRangePicker({
  value,
  onChange,
  minYear,
  maxYear,
  disabled,
  className,
  shortcuts,
  id,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
}: MonthRangePickerProps) {
  const nowYear = new Date().getFullYear();
  const minY = minYear ?? nowYear - 3;
  const maxY = maxYear ?? nowYear + 4;

  const [start, setStart] = useState<Draft>(() => toDraft(value?.start));
  const [end, setEnd] = useState<Draft>(() => toDraft(value?.end));

  // Nilai diubah dari luar (pintasan / reset form) → samakan isian.
  const valueStart = value?.start;
  const valueEnd = value?.end;
  useEffect(() => {
    if (valueStart && valueEnd) {
      setStart(toDraft(valueStart));
      setEnd(toDraft(valueEnd));
    }
  }, [valueStart, valueEnd]);

  const years = useMemo(() => {
    const out: number[] = [];
    for (let y = minY; y <= maxY; y++) out.push(y);
    // Pastikan tahun dari nilai yang sudah ada tetap bisa ditampilkan.
    for (const y of [start.year, end.year]) {
      if (y !== null && !out.includes(y)) out.push(y);
    }
    return out.sort((a, b) => a - b);
  }, [minY, maxY, start.year, end.year]);

  function emit(nextStart: Draft, nextEnd: Draft) {
    setStart(nextStart);
    setEnd(nextEnd);
    if (
      nextStart.month === null ||
      nextStart.year === null ||
      nextEnd.month === null ||
      nextEnd.year === null
    ) {
      onChange(null);
      return;
    }
    const startIdx = nextStart.year * 12 + (nextStart.month - 1);
    const endIdx = nextEnd.year * 12 + (nextEnd.month - 1);
    if (endIdx < startIdx) {
      onChange(null);
      return;
    }
    onChange({
      start: format(nextStart.year, nextStart.month),
      end: format(nextEnd.year, nextEnd.month),
    });
  }

  const complete =
    start.month !== null && start.year !== null && end.month !== null && end.year !== null;
  const reversed =
    complete &&
    end.year! * 12 + (end.month! - 1) < start.year! * 12 + (start.month! - 1);
  const count = complete && !reversed ? countMonthsInRange(value) : 0;
  const anyFilled =
    start.month !== null || start.year !== null || end.month !== null || end.year !== null;

  function renderPair(
    which: 'mulai' | 'akhir',
    draft: Draft,
    onMonth: (m: number) => void,
    onYear: (y: number) => void,
  ) {
    return (
      <div className="space-y-2">
        <div className="text-xs font-medium text-slate-600">Periode {which}</div>
        <div className="grid grid-cols-2 gap-2">
          <Select
            value={draft.month !== null ? String(draft.month) : ''}
            onValueChange={(v) => onMonth(Number(v))}
            disabled={disabled}
          >
            <SelectTrigger
              id={which === 'mulai' ? id : undefined}
              aria-label={`Bulan ${which}`}
              aria-describedby={which === 'mulai' ? ariaDescribedBy : undefined}
              aria-invalid={ariaInvalid}
            >
              <SelectValue placeholder="Bulan" />
            </SelectTrigger>
            <SelectContent>
              {MONTH_LABELS.map((label, idx) => (
                <SelectItem key={label} value={String(idx + 1)}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={draft.year !== null ? String(draft.year) : ''}
            onValueChange={(v) => onYear(Number(v))}
            disabled={disabled}
          >
            <SelectTrigger aria-label={`Tahun ${which}`} aria-invalid={ariaInvalid}>
              <SelectValue placeholder="Tahun" />
            </SelectTrigger>
            <SelectContent>
              {years.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    );
  }

  return (
    <div className={cn('space-y-2', className)}>
      {shortcuts && shortcuts.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-500">Pintasan:</span>
          {shortcuts.map((sc) => (
            <Button
              key={sc.label}
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={disabled}
              title={sc.title}
              onClick={() => emit(toDraft(sc.value.start), toDraft(sc.value.end))}
            >
              {sc.label}
            </Button>
          ))}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        {renderPair(
          'mulai',
          start,
          (m) => emit({ ...start, month: m }, end),
          (y) => emit({ ...start, year: y }, end),
        )}
        {renderPair(
          'akhir',
          end,
          (m) => emit(start, { ...end, month: m }),
          (y) => emit(start, { ...end, year: y }),
        )}
      </div>

      <p
        className={cn('text-xs', reversed ? 'text-destructive' : 'text-slate-500')}
        role={reversed ? 'alert' : 'status'}
        aria-live="polite"
      >
        {reversed
          ? 'Periode akhir lebih awal daripada periode mulai. Perbaiki salah satunya.'
          : count > 0 && value
            ? `${formatPeriode(start.year!, start.month!)} s.d. ${formatPeriode(end.year!, end.month!)} = ${count} bulan`
            : anyFilled
              ? 'Lengkapi bulan dan tahun untuk periode mulai dan periode akhir.'
              : 'Pilih bulan dan tahun mulai, lalu bulan dan tahun akhir.'}
      </p>
    </div>
  );
}

export { MONTH_LABELS };
