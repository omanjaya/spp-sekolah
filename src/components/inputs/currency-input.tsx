'use client';

import {
  forwardRef,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type ComponentPropsWithoutRef,
} from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const formatter = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

/**
 * @deprecated Pakai `formatRupiah` dari `@/lib/format`. Dipertahankan agar
 * impor lama tetap jalan (nilai kosong → string kosong).
 */
export function formatRupiah(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  const n = typeof value === 'string' ? Number(value.replace(/\D/g, '')) : value;
  if (Number.isNaN(n)) return '';
  return `Rp ${formatter.format(n)}`;
}

interface CurrencyInputProps extends Omit<ComponentPropsWithoutRef<'input'>, 'onChange' | 'value'> {
  value: number | null | undefined;
  onChange: (value: number | null) => void;
}

/** Jumlah digit di `text` sebelum posisi `pos`. */
function digitsBefore(text: string, pos: number): number {
  let n = 0;
  for (let i = 0; i < pos && i < text.length; i += 1) {
    const ch = text.charAt(i);
    if (ch >= '0' && ch <= '9') n += 1;
  }
  return n;
}

/** Posisi di `text` tepat setelah digit ke-`count`. */
function posAfterDigits(text: string, count: number): number {
  if (count <= 0) return 0;
  let n = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charAt(i);
    if (ch >= '0' && ch <= '9') {
      n += 1;
      if (n === count) return i + 1;
    }
  }
  return text.length;
}

/**
 * Input nominal Rupiah: menampilkan pemisah ribuan ("350.000") dan
 * mengembalikan angka bulat. Posisi kursor dipertahankan saat mengedit di
 * tengah angka (tidak melompat ke ujung ketika pemisah ribuan bergeser).
 */
export const CurrencyInput = forwardRef<HTMLInputElement, CurrencyInputProps>(
  function CurrencyInput({ value, onChange, className, ...rest }, ref) {
    const innerRef = useRef<HTMLInputElement>(null);
    useImperativeHandle(ref, () => innerRef.current as HTMLInputElement);

    /** Jumlah digit di kiri kursor yang harus dipulihkan setelah render. */
    const pendingCaret = useRef<number | null>(null);

    const displayed =
      value === null || value === undefined || Number.isNaN(value) ? '' : formatter.format(value);

    useLayoutEffect(() => {
      const el = innerRef.current;
      const digits = pendingCaret.current;
      pendingCaret.current = null;
      if (!el || digits === null || document.activeElement !== el) return;
      const pos = posAfterDigits(el.value, digits);
      el.setSelectionRange(pos, pos);
    });

    return (
      <div className="relative">
        <span
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500"
          aria-hidden="true"
        >
          Rp
        </span>
        <Input
          ref={innerRef}
          inputMode="numeric"
          autoComplete="off"
          className={cn('pl-10 font-mono', className)}
          {...rest}
          value={displayed}
          onChange={(e) => {
            const raw = e.target.value;
            const caret = e.target.selectionStart ?? raw.length;
            // Angka nol di depan dibuang oleh Number(), jadi hitung digit
            // di kiri kursor terhadap teks tanpa nol di depan.
            const leading = raw.replace(/\D/g, '').match(/^0+(?=\d)/)?.[0].length ?? 0;
            pendingCaret.current = Math.max(0, digitsBefore(raw, caret) - leading);
            const digits = raw.replace(/\D/g, '').slice(0, 13);
            onChange(digits === '' ? null : Number(digits));
          }}
        />
      </div>
    );
  },
);
