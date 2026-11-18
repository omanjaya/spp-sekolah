'use client';

import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

interface FormFieldWrapperProps {
  label: string;
  /** Opsional. Kalau kosong, id dibuat otomatis dan dipasang ke elemen anak tunggal. */
  htmlFor?: string;
  required?: boolean;
  hint?: string;
  error?: string;
  className?: string;
  children: ReactNode;
}

type FieldChildProps = {
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
};

/**
 * Label + kontrol + hint/error. Label selalu terhubung ke kontrolnya:
 * bila anak adalah satu elemen tanpa `id`, id otomatis disuntikkan beserta
 * `aria-describedby` (hint/error) dan `aria-invalid`.
 */
export function FormFieldWrapper({
  label,
  htmlFor,
  required,
  hint,
  error,
  className,
  children,
}: FormFieldWrapperProps) {
  const autoId = useId();
  const child = isValidElement(children) ? (children as ReactElement<FieldChildProps>) : null;
  const controlId = htmlFor ?? child?.props.id ?? autoId;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const describedBy = error ? errorId : hint ? hintId : undefined;

  const control = child
    ? cloneElement(child, {
        id: controlId,
        'aria-describedby': child.props['aria-describedby'] ?? describedBy,
        'aria-invalid': child.props['aria-invalid'] ?? (error ? true : undefined),
      })
    : children;

  return (
    <div className={cn('space-y-2', className)}>
      <Label htmlFor={controlId} className="flex items-center gap-1">
        {label}
        {required ? (
          <span className="text-destructive" aria-hidden="true">
            *
          </span>
        ) : null}
      </Label>
      {control}
      {hint && !error ? (
        <p id={hintId} className="text-xs text-slate-500">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
