import type { NextRequest } from 'next/server'

import { apiHandler, requireRole } from '@/lib/api-handler'
import { ROLES } from '@/core/constants'
import { tagihanRekapFilterSchema } from '@/lib/validators/tagihan-rekap.schema'
import { tagihanRekapService } from '@/services/tagihan-rekap.service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Rekap semua tagihan (terbayar + belum terbayar) per siswa × periode. */
export const GET = apiHandler(async (req: NextRequest) => {
  await requireRole([ROLES.SUPER_ADMIN, ROLES.BENDAHARA, ROLES.TU, ROLES.VIEWER])
  const filter = tagihanRekapFilterSchema.parse(Object.fromEntries(req.nextUrl.searchParams))
  const result = await tagihanRekapService.list(filter)
  return {
    data: { items: result.items, ringkasan: result.ringkasan },
    meta: {
      page: result.page,
      limit: result.limit,
      total: result.total,
      totalPages: result.totalPages,
    },
  }
})
