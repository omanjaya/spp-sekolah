import type { NextRequest } from 'next/server'

import { apiHandler, requireAuth, requireRole } from '@/lib/api-handler'
import { ROLES } from '@/core/constants'
import { idSchema } from '@/lib/validators/common.schema'
import { ForbiddenError } from '@/core/errors'
import { updateOwnProfileSchema, userUpdateSchema } from '@/lib/validators/user.schema'
import { userService } from '@/services/user.service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type RouteParams = { params: Promise<{ id: string }> }

function pickId(raw: string | string[] | undefined): string {
  const v = Array.isArray(raw) ? raw[0] : raw
  return idSchema.parse(v)
}

export async function GET(req: NextRequest, ctx: RouteParams): Promise<Response> {
  return apiHandler(async () => {
    await requireRole([ROLES.SUPER_ADMIN])
    const { id } = await ctx.params
    return userService.getById(pickId(id))
  })(req)
}

/**
 * Rules:
 *  - SUPER_ADMIN boleh mengubah semua field pengguna mana pun (dengan penjaga
 *    di service: tidak bisa menurunkan/menonaktifkan diri sendiri atau
 *    Super Admin terakhir).
 *  - Role lain hanya boleh mengubah NAMA akunnya sendiri — tidak pernah
 *    role, status aktif, atau email.
 */
export async function PATCH(req: NextRequest, ctx: RouteParams): Promise<Response> {
  return apiHandler(async () => {
    const me = await requireAuth()
    const { id } = await ctx.params
    const targetId = pickId(id)
    const payload = (await req.json()) as unknown

    if (me.role !== ROLES.SUPER_ADMIN) {
      if (me.userId !== targetId) throw new ForbiddenError()
      const body = updateOwnProfileSchema.parse(payload)
      return userService.updateOwnProfile(targetId, { nama: body.nama })
    }

    const body = userUpdateSchema.parse(payload)
    return userService.update(targetId, body, me.userId)
  })(req)
}

export async function DELETE(req: NextRequest, ctx: RouteParams): Promise<Response> {
  return apiHandler(async () => {
    const me = await requireRole([ROLES.SUPER_ADMIN])
    const { id } = await ctx.params
    const resolved = pickId(id)
    const result = await userService.remove(resolved, me.userId)
    return { id: resolved, ...result }
  })(req)
}
