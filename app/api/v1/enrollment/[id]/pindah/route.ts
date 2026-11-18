import type { NextRequest } from 'next/server'

import { apiHandler, requireRole } from '@/lib/api-handler'
import { ROLES } from '@/core/constants'
import { idSchema } from '@/lib/validators/common.schema'
import { enrollmentPindahSchema } from '@/lib/validators/enrollment.schema'
import { enrollmentService } from '@/services/enrollment.service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type RouteParams = { params: Promise<{ id: string }> }

/**
 * POST /api/v1/enrollment/:id/pindah — pindahkan siswa ke rombel lain di
 * tahun ajaran yang sama. Body: `{ rombelId }`.
 */
export async function POST(req: NextRequest, ctx: RouteParams): Promise<Response> {
  return apiHandler(async () => {
    const user = await requireRole([ROLES.SUPER_ADMIN, ROLES.BENDAHARA, ROLES.TU])
    const { id } = await ctx.params
    const body = enrollmentPindahSchema.parse(await req.json())
    return enrollmentService.pindahRombel(idSchema.parse(id), body.rombelId, user.userId)
  })(req)
}
