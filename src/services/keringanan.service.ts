import type { Prisma } from '@prisma/client'

import { ConflictError, NotFoundError } from '@/core/errors'
import { PAGINATION } from '@/core/constants'
import { prisma } from '@/lib/db'
import { keringananRepo } from '@/repositories/keringanan.repo'
import { siswaRepo } from '@/repositories/siswa.repo'
import { auditLogRepo } from '@/repositories/audit-log.repo'
import { invalidateMatrixCache } from '@/services/matrix-data.service'
import type {
  KeringananBulkAssignInput,
  KeringananBulkDeleteInput,
  KeringananCheckInput,
  KeringananCreateInput,
  KeringananFilterInput,
  KeringananUpdateInput,
} from '@/lib/validators/keringanan.schema'

/**
 * DTO — Decimal not involved here, but Date → ISO for consistency.
 */
export interface KeringananDto {
  id: string
  siswaId: string
  periodYear: number
  periodMonth: number
  jenis: string
  persentase: number
  alasan: string | null
  buktiUrl: string | null
  createdAt: string
  createdBy: string | null
  siswa?: {
    id: string
    nis: string
    nama: string
    angkatan: number
  }
}

/** Satu bulan milik satu siswa — dipakai untuk daftar "dilewati" / "sudah dibayar". */
export interface KeringananPeriodeInfo {
  siswaId: string
  nis: string
  nama: string
  year: number
  month: number
  /** Jenis keringanan yang sudah ada (untuk entri yang dilewati). */
  jenis?: string
}

export interface KeringananCheckResult {
  /** Bulan yang sudah punya keringanan — tidak akan ditimpa. */
  existing: KeringananPeriodeInfo[]
  /** Bulan yang sudah ada pembayaran TERBAYAR. */
  paid: KeringananPeriodeInfo[]
}

export interface KeringananBulkDeleteResult {
  dryRun: boolean
  count: number
  /** Periode paling awal & paling akhir yang terkena, format {year, month}. */
  periodStart: { year: number; month: number } | null
  periodEnd: { year: number; month: number } | null
  siswa: Array<{ id: string; nis: string; nama: string; count: number }>
}

const MAX_DETAIL = 300

function periodWhere(periods: Array<{ year: number; month: number }>) {
  return periods.map((p) => ({ periodYear: p.year, periodMonth: p.month }))
}

type KeringananRow = Prisma.KeringananGetPayload<{
  include: { siswa: { select: { id: true; nis: true; nama: true; angkatan: true } } }
}>

function toDto(row: KeringananRow | Prisma.KeringananGetPayload<Record<string, never>>): KeringananDto {
  const base: KeringananDto = {
    id: row.id,
    siswaId: row.siswaId,
    periodYear: row.periodYear,
    periodMonth: row.periodMonth,
    jenis: row.jenis,
    persentase: row.persentase,
    alasan: row.alasan,
    buktiUrl: row.buktiUrl,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
  }
  if ('siswa' in row && row.siswa) {
    base.siswa = {
      id: row.siswa.id,
      nis: row.siswa.nis,
      nama: row.siswa.nama,
      angkatan: row.siswa.angkatan,
    }
  }
  return base
}

export const keringananService = {
  async list(filter: KeringananFilterInput): Promise<{
    data: KeringananDto[]
    meta: { page: number; limit: number; total: number; totalPages: number }
  }> {
    const page = filter.page ?? PAGINATION.DEFAULT_PAGE
    const limit = filter.limit ?? PAGINATION.DEFAULT_LIMIT

    const where: Prisma.KeringananWhereInput = {}
    if (filter.siswaId) where.siswaId = filter.siswaId
    if (filter.jenis) where.jenis = filter.jenis
    if (filter.year !== undefined) where.periodYear = filter.year
    if (filter.month !== undefined) where.periodMonth = filter.month
    const siswaWhere: Prisma.SiswaWhereInput = {}
    if (filter.angkatan !== undefined) siswaWhere.angkatan = filter.angkatan
    const q = filter.search?.trim()
    if (q) {
      // Angka saja → awalan NIS; selain itu → nama mengandung.
      if (/^\d+$/.test(q)) siswaWhere.nis = { startsWith: q }
      else siswaWhere.nama = { contains: q, mode: 'insensitive' }
    }
    if (Object.keys(siswaWhere).length > 0) where.siswa = siswaWhere

    const [rows, total] = await Promise.all([
      prisma.keringanan.findMany({
        where,
        include: { siswa: { select: { id: true, nis: true, nama: true, angkatan: true } } },
        // Saat melihat satu siswa, urutkan kronologis; selain itu terbaru dulu.
        orderBy: filter.siswaId
          ? [{ periodYear: 'asc' }, { periodMonth: 'asc' }]
          : [{ periodYear: 'desc' }, { periodMonth: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      keringananRepo.count(where),
    ])

    return {
      data: rows.map(toDto),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    }
  },

  async getById(id: string): Promise<KeringananDto> {
    const row = await prisma.keringanan.findUnique({
      where: { id },
      include: { siswa: { select: { id: true, nis: true, nama: true, angkatan: true } } },
    })
    if (!row) throw new NotFoundError('Data keringanan tidak ditemukan.')
    return toDto(row)
  },

  async create(input: KeringananCreateInput, userId?: string): Promise<KeringananDto> {
    const siswa = await siswaRepo.findById(input.siswaId)
    if (!siswa) throw new NotFoundError('Siswa tidak ditemukan.')

    const existing = await keringananRepo.findByPeriod(
      input.siswaId,
      input.periodYear,
      input.periodMonth,
    )
    if (existing) {
      throw new ConflictError('Keringanan untuk periode ini sudah ada.')
    }

    const row = await prisma.keringanan.create({
      data: {
        siswa: { connect: { id: input.siswaId } },
        periodYear: input.periodYear,
        periodMonth: input.periodMonth,
        jenis: input.jenis,
        persentase: input.persentase,
        alasan: input.alasan ?? null,
        buktiUrl: input.buktiUrl ?? null,
        createdBy: userId ?? null,
      },
      include: { siswa: { select: { id: true, nis: true, nama: true, angkatan: true } } },
    })
    invalidateMatrixCache(siswa.angkatan)
    return toDto(row)
  },

  async update(id: string, input: KeringananUpdateInput): Promise<KeringananDto> {
    const existing = await keringananRepo.findById(id)
    if (!existing) throw new NotFoundError('Data keringanan tidak ditemukan.')

    const data: Prisma.KeringananUpdateInput = {}
    if (input.jenis !== undefined) data.jenis = input.jenis
    if (input.persentase !== undefined) data.persentase = input.persentase
    if (input.alasan !== undefined) data.alasan = input.alasan ?? null
    if (input.buktiUrl !== undefined) data.buktiUrl = input.buktiUrl ?? null

    const row = await prisma.keringanan.update({
      where: { id },
      data,
      include: { siswa: { select: { id: true, nis: true, nama: true, angkatan: true } } },
    })
    invalidateMatrixCache(row.siswa.angkatan)
    return toDto(row)
  },

  async remove(id: string): Promise<void> {
    const existing = await keringananRepo.findById(id)
    if (!existing) throw new NotFoundError('Data keringanan tidak ditemukan.')
    await keringananRepo.delete(id)
    invalidateMatrixCache()
  },

  /**
   * Cek (hanya baca) sebelum menyimpan: bulan yang sudah punya keringanan
   * dan bulan yang sudah ada pembayarannya.
   */
  async check(input: KeringananCheckInput): Promise<KeringananCheckResult> {
    const or = periodWhere(input.periods)
    const [existingRows, paidRows] = await Promise.all([
      prisma.keringanan.findMany({
        where: { siswaId: { in: input.siswaIds }, OR: or },
        select: {
          siswaId: true,
          periodYear: true,
          periodMonth: true,
          jenis: true,
          siswa: { select: { nis: true, nama: true } },
        },
        orderBy: [{ siswaId: 'asc' }, { periodYear: 'asc' }, { periodMonth: 'asc' }],
        take: MAX_DETAIL,
      }),
      prisma.pembayaran.findMany({
        where: { siswaId: { in: input.siswaIds }, statusBayar: 'TERBAYAR', OR: or },
        select: {
          siswaId: true,
          periodYear: true,
          periodMonth: true,
          siswa: { select: { nis: true, nama: true } },
        },
        orderBy: [{ siswaId: 'asc' }, { periodYear: 'asc' }, { periodMonth: 'asc' }],
        take: MAX_DETAIL,
      }),
    ])
    return {
      existing: existingRows.map((r) => ({
        siswaId: r.siswaId,
        nis: r.siswa.nis,
        nama: r.siswa.nama,
        year: r.periodYear,
        month: r.periodMonth,
        jenis: r.jenis,
      })),
      paid: paidRows.map((r) => ({
        siswaId: r.siswaId,
        nis: r.siswa.nis,
        nama: r.siswa.nama,
        year: r.periodYear,
        month: r.periodMonth,
      })),
    }
  },

  /**
   * Hapus banyak entri sekaligus (pilihan di tabel, atau semua bulan satu
   * siswa dengan jenis + alasan yang sama). `dryRun` hanya menghitung.
   * Penghapusan sungguhan dicatat di Audit Log beserta rinciannya.
   */
  async bulkDelete(
    input: KeringananBulkDeleteInput,
    userId?: string,
  ): Promise<KeringananBulkDeleteResult> {
    const where: Prisma.KeringananWhereInput = input.ids
      ? { id: { in: input.ids } }
      : {
          siswaId: input.match!.siswaId,
          jenis: input.match!.jenis,
          alasan: input.match!.alasan,
        }

    const rows = await prisma.keringanan.findMany({
      where,
      select: {
        id: true,
        siswaId: true,
        periodYear: true,
        periodMonth: true,
        jenis: true,
        persentase: true,
        alasan: true,
        siswa: { select: { nis: true, nama: true } },
      },
      orderBy: [{ periodYear: 'asc' }, { periodMonth: 'asc' }],
    })

    const perSiswa = new Map<string, { id: string; nis: string; nama: string; count: number }>()
    for (const r of rows) {
      const cur = perSiswa.get(r.siswaId)
      if (cur) cur.count += 1
      else perSiswa.set(r.siswaId, { id: r.siswaId, nis: r.siswa.nis, nama: r.siswa.nama, count: 1 })
    }
    const first = rows[0]
    const last = rows[rows.length - 1]
    const summary: KeringananBulkDeleteResult = {
      dryRun: input.dryRun,
      count: rows.length,
      periodStart: first ? { year: first.periodYear, month: first.periodMonth } : null,
      periodEnd: last ? { year: last.periodYear, month: last.periodMonth } : null,
      siswa: Array.from(perSiswa.values()),
    }
    if (input.dryRun || rows.length === 0) return summary

    const ids = rows.map((r) => r.id)
    const deleted = await prisma.keringanan.deleteMany({ where: { id: { in: ids } } })
    summary.count = deleted.count

    if (userId) {
      await auditLogRepo.create({
        user: { connect: { id: userId } },
        action: 'KERINGANAN_BULK_DELETE',
        entity: 'Keringanan',
        metadata: {
          count: deleted.count,
          periodStart: summary.periodStart,
          periodEnd: summary.periodEnd,
          siswa: summary.siswa.map((s) => ({ nis: s.nis, nama: s.nama, count: s.count })),
          // Simpan isi yang dihapus supaya bisa dibuat ulang bila keliru.
          rows: rows.slice(0, MAX_DETAIL).map((r) => ({
            nis: r.siswa.nis,
            year: r.periodYear,
            month: r.periodMonth,
            jenis: r.jenis,
            persentase: r.persentase,
            alasan: r.alasan,
          })),
        },
      })
    }
    invalidateMatrixCache()
    return summary
  },

  /**
   * Bulk assign: cross product siswaIds × periods. `createMany` with
   * `skipDuplicates` for idempotency (re-running with same inputs is safe).
   */
  async bulkAssign(
    input: KeringananBulkAssignInput,
    userId?: string,
  ): Promise<{
    attempted: number
    created: number
    skipped: number
    /** Bulan yang dilewati karena sudah punya keringanan (maks. 300 baris). */
    skippedDetail: KeringananPeriodeInfo[]
  }> {
    const { siswaIds, periods, jenis, persentase, alasan, buktiUrl } = input

    // Verify all siswa exist in a single query.
    const foundSiswa = await prisma.siswa.findMany({
      where: { id: { in: siswaIds } },
      select: { id: true },
    })
    if (foundSiswa.length !== siswaIds.length) {
      const foundSet = new Set(foundSiswa.map((s) => s.id))
      const missing = siswaIds.filter((id) => !foundSet.has(id))
      throw new NotFoundError('Sebagian siswa tidak ditemukan.', { missingSiswaIds: missing })
    }

    const rows: Prisma.KeringananCreateManyInput[] = []
    for (const siswaId of siswaIds) {
      for (const period of periods) {
        rows.push({
          siswaId,
          periodYear: period.year,
          periodMonth: period.month,
          jenis,
          persentase,
          alasan: alasan ?? null,
          buktiUrl: buktiUrl ?? null,
          createdBy: userId ?? null,
        })
      }
    }

    // Catat dulu entri yang sudah ada — itu yang akan dilewati (tidak ditimpa).
    const existing = await prisma.keringanan.findMany({
      where: { siswaId: { in: siswaIds }, OR: periodWhere(periods) },
      select: {
        siswaId: true,
        periodYear: true,
        periodMonth: true,
        jenis: true,
        siswa: { select: { nis: true, nama: true } },
      },
      orderBy: [{ siswaId: 'asc' }, { periodYear: 'asc' }, { periodMonth: 'asc' }],
      take: MAX_DETAIL,
    })

    const result = await prisma.$transaction(async (tx) => {
      return tx.keringanan.createMany({ data: rows, skipDuplicates: true })
    })

    if (userId) {
      await auditLogRepo.create({
        user: { connect: { id: userId } },
        action: 'KERINGANAN_BULK_ASSIGN',
        entity: 'Keringanan',
        metadata: {
          siswa: siswaIds.length,
          periods: periods.length,
          jenis,
          persentase,
          alasan: alasan ?? null,
          created: result.count,
          skipped: rows.length - result.count,
        },
      })
    }
    invalidateMatrixCache()

    return {
      attempted: rows.length,
      created: result.count,
      skipped: rows.length - result.count,
      skippedDetail: existing.map((r) => ({
        siswaId: r.siswaId,
        nis: r.siswa.nis,
        nama: r.siswa.nama,
        year: r.periodYear,
        month: r.periodMonth,
        jenis: r.jenis,
      })),
    }
  },
}
