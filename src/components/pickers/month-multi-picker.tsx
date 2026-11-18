'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { MONTH_LABELS, type PeriodCell } from '@/components/pickers/month-range-picker';
import { NAMA_BULAN_SINGKAT } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface MonthMultiPickerProps {
  value: PeriodCell[];
  onChange: (value: PeriodCell[]) => void;
  minYear?: number;
  maxYear?: number;
  disabled?: boolean;
  className?: string;
}

const MONTH_SHORT = NAMA_BULAN_SINGKAT;

function keyOf(year: number, month: number) {
  return `${year}-${month}`;
}

/**
 * Multi-select month grid. User navigates per year; ticks checkboxes to add
 * (year, month) tuples to `value`. Used for bulk keringanan assign.
 */
export function MonthMultiPicker({
  value,
  onChange,
  minYear,
  maxYear,
  disabled,
  className,
}: MonthMultiPickerProps) {
  const now = new Date();
  const minY = minYear ?? now.getFullYear() - 3;
  const maxY = maxYear ?? now.getFullYear() + 4;
  const [currentYear, setCurrentYear] = useState<number>(() => now.getFullYear());

  const years = useMemo(() => {
    const out: number[] = [];
    for (let y = minY; y <= maxY; y++) out.push(y);
    return out;
  }, [minY, maxY]);

  const selectedSet = useMemo(() => {
    const set = new Set<string>();
    for (const p of value) set.add(keyOf(p.year, p.month));
    return set;
  }, [value]);

  function toggle(month: number) {
    const key = keyOf(currentYear, month);
    const has = selectedSet.has(key);
    if (has) {
      onChange(value.filter((p) => !(p.year === currentYear && p.month === month)));
    } else {
      onChange([...value, { year: currentYear, month }]);
    }
  }

  function selectAllThisYear() {
    const existing = value.filter((p) => p.year !== currentYear);
    const added: PeriodCell[] = [];
    for (let m = 1; m <= 12; m++) added.push({ year: currentYear, month: m });
    onChange([...existing, ...added]);
  }

  function clearThisYear() {
    onChange(value.filter((p) => p.year !== currentYear));
  }

  /** Juli `currentYear` – Juni tahun berikutnya (satu tahun ajaran). */
  function selectTahunAjaran() {
    const wanted: PeriodCell[] = [];
    for (let m = 7; m <= 12; m++) wanted.push({ year: currentYear, month: m });
    for (let m = 1; m <= 6; m++) wanted.push({ year: currentYear + 1, month: m });
    const merged = [...value];
    for (const p of wanted) {
      if (!selectedSet.has(keyOf(p.year, p.month))) merged.push(p);
    }
    onChange(merged);
  }

  function clearAll() {
    onChange([]);
  }

  /** Ringkasan pilihan per tahun — supaya bulan di tahun lain tetap terlihat. */
  const perYear = useMemo(() => {
    const map = new Map<number, number[]>();
    for (const p of value) {
      const list = map.get(p.year) ?? [];
      list.push(p.month);
      map.set(p.year, list);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([year, months]) => ({ year, months: months.sort((a, b) => a - b) }));
  }, [value]);

  function goPrev() {
    setCurrentYear((y) => Math.max(minY, y - 1));
  }
  function goNext() {
    setCurrentYear((y) => Math.min(maxY, y + 1));
  }

  return (
    <div className={cn('space-y-3', className)}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={goPrev}
            disabled={disabled || currentYear <= minY}
            aria-label="Tahun sebelumnya"
            className="h-8 w-8"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Select
            value={String(currentYear)}
            onValueChange={(v) => setCurrentYear(Number(v))}
            disabled={disabled}
          >
            <SelectTrigger className="h-8 w-28" aria-label="Tahun">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={goNext}
            disabled={disabled || currentYear >= maxY}
            aria-label="Tahun berikutnya"
            className="h-8 w-8"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={selectAllThisYear}
            disabled={disabled}
            className="h-8 text-xs"
          >
            Pilih semua {currentYear}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={clearThisYear}
            disabled={disabled}
            className="h-8 text-xs"
          >
            Kosongkan {currentYear}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={selectTahunAjaran}
          disabled={disabled || currentYear >= maxY}
          className="h-7 px-2 text-xs"
          title={`Centang Juli ${currentYear} sampai Juni ${currentYear + 1}`}
        >
          + Satu tahun ajaran (Jul {currentYear} – Jun {currentYear + 1})
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {MONTH_SHORT.map((label, idx) => {
          const month = idx + 1;
          const key = keyOf(currentYear, month);
          const checked = selectedSet.has(key);
          return (
            <label
              key={label}
              className={cn(
                'flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors',
                checked
                  ? 'border-slate-900 bg-slate-900/5 text-slate-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                disabled && 'pointer-events-none opacity-60',
              )}
            >
              <Checkbox
                checked={checked}
                onCheckedChange={() => toggle(month)}
                aria-label={`${MONTH_LABELS[idx]} ${currentYear}`}
              />
              <span className="flex-1 truncate">
                {label} <span className="text-slate-400">{currentYear}</span>
              </span>
            </label>
          );
        })}
      </div>

      <div className="space-y-1.5 rounded-md border border-slate-200 bg-slate-50/60 p-2 text-xs text-slate-600">
        <div className="flex items-center justify-between gap-2">
          <span>
            Total terpilih:{' '}
            <span className="font-semibold text-slate-900">{value.length}</span> bulan
            {perYear.length > 1 ? ` di ${perYear.length} tahun` : ''}
          </span>
          {value.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearAll}
              disabled={disabled}
              className="h-6 px-2 text-xs"
            >
              Kosongkan semua
            </Button>
          ) : null}
        </div>
        {perYear.length > 0 ? (
          <ul className="space-y-1">
            {perYear.map(({ year, months }) => (
              <li key={year} className="flex flex-wrap items-baseline gap-1">
                <button
                  type="button"
                  onClick={() => setCurrentYear(year)}
                  disabled={disabled}
                  className={cn(
                    'rounded px-1 font-mono font-semibold underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    year === currentYear ? 'text-slate-900' : 'text-slate-600',
                  )}
                  title={`Lihat tahun ${year}`}
                >
                  {year}
                </button>
                <span>
                  {months.map((m) => MONTH_SHORT[m - 1]).join(', ')} ({months.length} bulan)
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate-500">Belum ada bulan yang dicentang.</p>
        )}
      </div>
    </div>
  );
}
