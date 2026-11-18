'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { AuditLogRow } from '@/services/audit.service';

export interface UseAuditLogParams {
  userId?: string;
  action?: string;
  entity?: string;
  /** `YYYY-MM-DD`, ditafsirkan sebagai tanggal WITA oleh server. */
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

export interface AuditLogPage {
  rows: AuditLogRow[];
  total: number;
  totalPages: number;
}

export async function fetchAuditLog(params: UseAuditLogParams): Promise<AuditLogPage> {
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    usp.set(k, String(v));
  }
  const res = await fetch(`/api/v1/audit-log?${usp.toString()}`);
  const json = (await res.json().catch(() => null)) as {
    success?: boolean;
    data?: AuditLogRow[];
    meta?: { total?: number; totalPages?: number };
    error?: { message?: string };
  } | null;
  if (!res.ok || !json?.success) {
    throw new Error(json?.error?.message ?? `Gagal memuat audit log (${res.status}).`);
  }
  const rows = json.data ?? [];
  return {
    rows,
    total: json.meta?.total ?? rows.length,
    totalPages: json.meta?.totalPages ?? 1,
  };
}

export function useAuditLog(params: UseAuditLogParams = {}) {
  return useQuery({
    queryKey: ['audit-log', params],
    queryFn: () => fetchAuditLog(params),
    placeholderData: keepPreviousData,
  });
}
