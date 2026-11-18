import type { NextRequest } from 'next/server'

import { apiHandler, requireRole } from '@/lib/api-handler'
import { ROLES } from '@/core/constants'
import { keringananCheckSchema } from '@/lib/validators/keringanan.schema'
import { keringananService } from '@/services/keringanan.service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * POST /api/v1/keringanan/check — hanya membaca. Mengembalikan bulan yang
 * sudah punya keringanan dan bulan yang sudah ada pembayarannya, untuk
 * peringatan di form sebelum menyimpan.
 */
export const POST = apiHandler(async (req: NextRequest) => {
  await requireRole([ROLES.SUPER_ADMIN])
  const body = keringananCheckSchema.parse(await req.json())
  return keringananService.check(body)
})
