import { z } from 'zod'

import { idSchema, paginationSchema } from './common.schema'

export const TAGIHAN_REKAP_STATUS = ['TERBAYAR', 'BELUM', 'KERINGANAN', 'PELUNASAN'] as const
export type TagihanRekapStatus = (typeof TAGIHAN_REKAP_STATUS)[number]

/**
 * Filter rekap "semua tagihan" (terbayar + belum terbayar) di halaman rekonsiliasi.
 * Nama parameter sengaja sama dengan filter pembayaran supaya UI bisa memakai
 * state filter yang sama.
 */
export const tagihanRekapFilterSchema = paginationSchema.extend({
  angkatan: z.coerce.number().int().min(2000).max(2100).optional(),
  tahunAjaranId: idSchema.optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  status: z.enum(TAGIHAN_REKAP_STATUS).optional(),
  q: z.string().trim().max(200).optional(),
})
export type TagihanRekapFilterInput = z.infer<typeof tagihanRekapFilterSchema>
