import type { NextRequest } from 'next/server'

import { apiHandler, requireRole } from '@/lib/api-handler'
import { ROLES } from '@/core/constants'
import { keringananBulkDeleteSchema } from '@/lib/validators/keringanan.schema'
import { keringananService } from '@/services/keringanan.service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * POST /api/v1/keringanan/bulk-delete
 *
 * Body: `{ ids }` atau `{ match: { siswaId, jenis, alasan } }`, plus
 * `dryRun` (hanya menghitung, dipakai dialog konfirmasi).
 */
export const POST = apiHandler(async (req: NextRequest) => {
  const user = await requireRole([ROLES.SUPER_ADMIN])
  const body = keringananBulkDeleteSchema.parse(await req.json())
  return keringananService.bulkDelete(body, user.userId)
})
