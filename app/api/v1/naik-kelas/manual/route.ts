import { z } from 'zod'

import { apiHandler, requireRole } from '@/lib/api-handler'
import { ROLES } from '@/core/constants'
import { prisma } from '@/lib/db'
import { ConflictError, NotFoundError, ValidationError } from '@/core/errors'
import { auditLogRepo } from '@/repositories/audit-log.repo'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const bodySchema = z.object({
  siswaId: z.string().min(1),
  rombelKode: z.string().trim().min(1, 'Rombel tujuan wajib diisi.'),
  tahunAjaranId: z.string().min(1),
  /**
   * Harus `true` secara eksplisit supaya rombel yang belum ada boleh dibuat.
   * Tanpa ini, kode yang salah ketik (mis. "XI.66") ditolak — tidak lagi
   * membuat rombel baru secara diam-diam.
   */
  buatRombelBaru: z.boolean().optional().default(false),
})

/** Format kode rombel yang sah: X.1, XI.12, XII.3 (titik atau strip). */
const KODE_ROMBEL = /^(XII|XI|X)[.\-](\d{1,2})$/

export const POST = apiHandler(async (req) => {
  const actor = await requireRole([ROLES.SUPER_ADMIN, ROLES.BENDAHARA])
  const body = bodySchema.parse(await req.json())

  const [siswa, ta] = await Promise.all([
    prisma.siswa.findUnique({
      where: { id: body.siswaId },
      select: { id: true, nis: true, nama: true },
    }),
    prisma.tahunAjaran.findUnique({
      where: { id: body.tahunAjaranId },
      select: { id: true, kode: true },
    }),
  ])

  if (!siswa) throw new NotFoundError('Siswa tidak ditemukan.')
  if (!ta) throw new NotFoundError('Tahun ajaran tidak ditemukan.')

  const existing = await prisma.enrollment.findUnique({
    where: {
      siswaId_tahunAjaranId: {
        siswaId: siswa.id,
        tahunAjaranId: ta.id,
      },
    },
  })
  if (existing) {
    throw new ConflictError(
      `${siswa.nama} (${siswa.nis}) sudah punya kelas di tahun ajaran ${ta.kode}. Untuk memindahkannya ke rombel lain, buka halaman detail siswa lalu pakai “Pindah Rombel”.`,
    )
  }

  const kode = body.rombelKode.trim().toUpperCase()

  let rombel = await prisma.rombel.findFirst({
    where: { tahunAjaranId: ta.id, kode: { equals: kode, mode: 'insensitive' } },
  })
  let rombelDibuat = false

  if (!rombel) {
    if (!body.buatRombelBaru) {
      throw new NotFoundError(
        `Rombel "${kode}" belum ada di tahun ajaran ${ta.kode}. Pilih rombel dari daftar, atau centang “Buat rombel baru” bila memang rombel baru.`,
      )
    }
    const match = KODE_ROMBEL.exec(kode)
    if (!match) {
      throw new ValidationError(
        `Kode rombel "${kode}" tidak sesuai format. Contoh yang benar: X.1, XI.6, XII.12.`,
      )
    }
    const grade = match[1] as 'X' | 'XI' | 'XII'
    const nomor = Number(match[2])
    if (nomor < 1 || nomor > 30) {
      throw new ValidationError('Nomor rombel harus antara 1 dan 30.')
    }
    rombel = await prisma.rombel.create({
      data: {
        tahunAjaranId: ta.id,
        grade,
        nomor,
        kode: `${grade}.${nomor}`,
      },
    })
    rombelDibuat = true
  }

  const enrollment = await prisma.enrollment.create({
    data: {
      siswaId: siswa.id,
      rombelId: rombel.id,
      tahunAjaranId: ta.id,
    },
  })

  await auditLogRepo
    .create({
      user: { connect: { id: actor.userId } },
      action: 'NAIK_KELAS_MANUAL',
      entity: 'Enrollment',
      entityId: enrollment.id,
      metadata: {
        nis: siswa.nis,
        nama: siswa.nama,
        rombelKode: rombel.kode,
        rombelDibuat,
        tahunAjaran: ta.kode,
      },
    })
    .catch(() => {})

  return {
    enrollmentId: enrollment.id,
    nis: siswa.nis,
    nama: siswa.nama,
    rombelKode: rombel.kode,
    rombelDibuat,
    tahunAjaran: ta.kode,
  }
})
