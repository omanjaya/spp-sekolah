/**
 * Rekap "semua tagihan": satu baris per siswa × periode iuran, baik yang sudah
 * terbayar maupun yang belum. Dipakai halaman Data Rekonsiliasi (mode "Semua
 * tagihan") dan ekspor Excel-nya.
 *
 * Periode yang ditagihkan ke seorang siswa = 36 bulan sejak Juli tahun
 * angkatannya (sama dengan jendela roll-forward di import.service), ditambah
 * periode lain di luar jendela itu yang ternyata ada pembayarannya.
 *
 * Status tiap baris:
 *   TERBAYAR   — ada Pembayaran berstatus TERBAYAR
 *   KERINGANAN — ada Keringanan 100%
 *   PELUNASAN  — tercakup rentang Pelunasan
 *   BELUM      — selain itu. Periode yang belum jatuh tempo (setelah bulan
 *                berjalan WITA) tidak ditampilkan sebagai BELUM.
 *
 * Seluruh perhitungan dilakukan di Postgres supaya urut/halaman/total
 * berlaku atas seluruh data, bukan hanya halaman yang tampil.
 */

import { Prisma } from '@prisma/client'

import { prisma } from '@/lib/db'
import { PAGINATION } from '@/core/constants'
import type {
  TagihanRekapFilterInput,
  TagihanRekapStatus,
} from '@/lib/validators/tagihan-rekap.schema'

export interface TagihanRekapDto {
  /** Kunci baris: `${siswaId}:${tahun}-${bulan}`. */
  id: string
  siswaId: string
  siswa: {
    id: string
    nis: string
    nama: string
    angkatan: number | null
    alamat: string | null
    catatan: string | null
  }
  rombel: {
    id: string
    kode: string
    grade: 'X' | 'XI' | 'XII'
    nomor: number
    tahunAjaranKode: string | null
  } | null
  periodYear: number
  periodMonth: number
  amount: number
  biayaAdm: number
  tanggalTransaksi: string | null
  noBukti: string | null
  kodeCabang: string | null
  tellerUser: string | null
  statusBayar: TagihanRekapStatus
  source: 'IMPORT_EXCEL' | 'PASTE_SPREADSHEET' | 'MANUAL' | null
  catatan: string | null
  /** Periode ini masih ada di master tagihan BPD (file tagihan terakhir). */
  ditagihBpd: boolean
}

export interface TagihanRekapRingkasan {
  status: TagihanRekapStatus
  jumlah: number
  nominal: number
}

export interface TagihanRekapListResult {
  items: TagihanRekapDto[]
  page: number
  limit: number
  total: number
  totalPages: number
  ringkasan: TagihanRekapRingkasan[]
}

interface RawRow {
  siswa_id: string
  nis: string
  nama: string
  angkatan: number | null
  alamat: string | null
  siswa_catatan: string | null
  y: number
  m: number
  status: TagihanRekapStatus
  amount: Prisma.Decimal | number | null
  biaya_adm: Prisma.Decimal | number | null
  tanggal_transaksi: Date | null
  no_bukti: string | null
  kode_cabang: string | null
  teller_user: string | null
  source: TagihanRekapDto['source']
  catatan: string | null
  ditagih_bpd: boolean
  rombel_id: string | null
  rombel_kode: string | null
  rombel_grade: 'X' | 'XI' | 'XII' | null
  rombel_nomor: number | null
  ta_kode: string | null
}

/** Tahun*100+bulan berjalan menurut WITA (UTC+8). */
function nowYmWita(): number {
  const d = new Date(Date.now() + 8 * 60 * 60 * 1000)
  return d.getUTCFullYear() * 100 + (d.getUTCMonth() + 1)
}

const SORT_COLUMNS: Record<string, string> = {
  nis: 'nis',
  nama: 'nama',
  angkatan: 'angkatan',
  amount: 'amount',
  biayaAdm: 'biaya_adm',
  tanggalTransaksi: 'tanggal_transaksi',
  statusBayar: 'status',
  kodeCabang: 'kode_cabang',
  tellerUser: 'teller_user',
  noBukti: 'no_bukti',
  source: 'source',
}

function orderBySql(sortBy: string | undefined, sortOrder: 'asc' | 'desc' | undefined): Prisma.Sql {
  const dir = sortOrder === 'desc' ? 'DESC' : 'ASC'
  const tie = 'nis ASC, y ASC, m ASC'
  if (sortBy === 'periode') return Prisma.raw(`y ${dir}, m ${dir}, nis ASC`)
  const col = sortBy ? SORT_COLUMNS[sortBy] : undefined
  // Nilai hanya berasal dari whitelist di atas — aman untuk Prisma.raw.
  if (col) return Prisma.raw(`${col} ${dir} NULLS LAST, ${tie}`)
  return Prisma.raw(tie)
}

async function buildRowsCte(filter: TagihanRekapFilterInput): Promise<Prisma.Sql | null> {
  // ── Filter siswa (dipakai sedini mungkin supaya grid tidak dibangun untuk semua siswa)
  const siswaConds: Prisma.Sql[] = [Prisma.sql`TRUE`]
  if (filter.angkatan) siswaConds.push(Prisma.sql`s.angkatan = ${filter.angkatan}`)

  // ── Filter baris
  const rowConds: Prisma.Sql[] = [
    Prisma.sql`(status <> 'BELUM' OR y * 100 + m <= ${nowYmWita()})`,
  ]
  if (filter.q) {
    if (/^\d+$/.test(filter.q)) {
      siswaConds.push(Prisma.sql`s.nis LIKE ${`${filter.q}%`}`)
    } else {
      const like = `%${filter.q}%`
      rowConds.push(Prisma.sql`(nama ILIKE ${like} OR no_bukti ILIKE ${like})`)
    }
  }
  if (filter.year) rowConds.push(Prisma.sql`y = ${filter.year}`)
  if (filter.month) rowConds.push(Prisma.sql`m = ${filter.month}`)
  if (filter.status) rowConds.push(Prisma.sql`status = ${filter.status}`)
  if (filter.tahunAjaranId) {
    const ta = await prisma.tahunAjaran.findUnique({
      where: { id: filter.tahunAjaranId },
      select: { tahunMulai: true },
    })
    if (!ta) return null
    rowConds.push(
      Prisma.sql`y * 100 + m BETWEEN ${ta.tahunMulai * 100 + 7} AND ${(ta.tahunMulai + 1) * 100 + 6}`,
    )
  }

  return Prisma.sql`
    WITH sis AS (
      SELECT s.id, s.nis, s.nama, s.angkatan, s.alamat, s.catatan
      FROM "Siswa" s
      WHERE ${Prisma.join(siswaConds, ' AND ')}
    ),
    periode AS (
      SELECT s.id AS siswa_id,
             (s.angkatan + (g.i + 6) / 12)::int AS y,
             ((g.i + 6) % 12 + 1)::int AS m
      FROM sis s CROSS JOIN generate_series(0, 35) AS g(i)
      UNION
      SELECT p."siswaId", p."periodYear", p."periodMonth"
      FROM "Pembayaran" p JOIN sis s ON s.id = p."siswaId"
      WHERE p."statusBayar" = 'TERBAYAR'
    ),
    semua AS (
      SELECT
        s.id AS siswa_id, s.nis, s.nama, s.angkatan, s.alamat, s.catatan AS siswa_catatan,
        pr.y, pr.m,
        CASE
          WHEN p.id IS NOT NULL THEN 'TERBAYAR'
          WHEN k.id IS NOT NULL AND k.persentase >= 100 THEN 'KERINGANAN'
          WHEN EXISTS (
            SELECT 1 FROM "Pelunasan" x
            WHERE x."siswaId" = s.id
              AND pr.y * 100 + pr.m BETWEEN replace(x."periodeMulai", '-', '')::int
                                        AND replace(x."periodeAkhir", '-', '')::int
          ) THEN 'PELUNASAN'
          ELSE 'BELUM'
        END AS status,
        COALESCE(p.amount, t.nominal, ta."nominalSppDefault", 350000) AS amount,
        COALESCE(p."biayaAdm", 0) AS biaya_adm,
        p."tanggalTransaksi" AS tanggal_transaksi,
        p."noBukti" AS no_bukti,
        p."kodeCabang" AS kode_cabang,
        p."tellerUser" AS teller_user,
        p.source::text AS source,
        COALESCE(
          p.catatan,
          CASE WHEN k.id IS NOT NULL
            THEN 'Keringanan ' || k.jenis::text || ' ' || k.persentase || '%'
          END
        ) AS catatan,
        (t.id IS NOT NULL) AS ditagih_bpd,
        r.id AS rombel_id, r.kode AS rombel_kode, r.grade::text AS rombel_grade,
        r.nomor AS rombel_nomor, ta.kode AS ta_kode
      FROM periode pr
      JOIN sis s ON s.id = pr.siswa_id
      LEFT JOIN "Pembayaran" p
        ON p."siswaId" = s.id AND p."periodYear" = pr.y AND p."periodMonth" = pr.m
       AND p."statusBayar" = 'TERBAYAR'
      LEFT JOIN "Keringanan" k
        ON k."siswaId" = s.id AND k."periodYear" = pr.y AND k."periodMonth" = pr.m
      LEFT JOIN "TagihanBpdMaster" t
        ON t.nis = s.nis AND t.tahun = pr.y AND t.bulan = pr.m
      LEFT JOIN "TahunAjaran" ta
        ON ta."tahunMulai" = CASE WHEN pr.m >= 7 THEN pr.y ELSE pr.y - 1 END
      LEFT JOIN "Enrollment" e ON e."siswaId" = s.id AND e."tahunAjaranId" = ta.id
      LEFT JOIN "Rombel" r ON r.id = e."rombelId"
    ),
    hasil AS (
      SELECT * FROM semua WHERE ${Prisma.join(rowConds, ' AND ')}
    )
  `
}

function toDto(r: RawRow): TagihanRekapDto {
  return {
    id: `${r.siswa_id}:${r.y}-${r.m}`,
    siswaId: r.siswa_id,
    siswa: {
      id: r.siswa_id,
      nis: r.nis,
      nama: r.nama,
      angkatan: r.angkatan,
      alamat: r.alamat,
      catatan: r.siswa_catatan,
    },
    rombel:
      r.rombel_id && r.rombel_kode && r.rombel_grade && r.rombel_nomor !== null
        ? {
            id: r.rombel_id,
            kode: r.rombel_kode,
            grade: r.rombel_grade,
            nomor: r.rombel_nomor,
            tahunAjaranKode: r.ta_kode,
          }
        : null,
    periodYear: r.y,
    periodMonth: r.m,
    amount: Number(r.amount ?? 0),
    biayaAdm: Number(r.biaya_adm ?? 0),
    tanggalTransaksi: r.tanggal_transaksi ? r.tanggal_transaksi.toISOString() : null,
    noBukti: r.no_bukti,
    kodeCabang: r.kode_cabang,
    tellerUser: r.teller_user,
    statusBayar: r.status,
    source: r.source,
    catatan: r.catatan,
    ditagihBpd: r.ditagih_bpd,
  }
}

async function ringkasan(cte: Prisma.Sql): Promise<TagihanRekapRingkasan[]> {
  const rows = await prisma.$queryRaw<
    Array<{ status: TagihanRekapStatus; jumlah: bigint; nominal: Prisma.Decimal | null }>
  >(Prisma.sql`${cte} SELECT status, count(*) AS jumlah, sum(amount) AS nominal FROM hasil GROUP BY status`)
  return rows.map((r) => ({
    status: r.status,
    jumlah: Number(r.jumlah),
    nominal: Number(r.nominal ?? 0),
  }))
}

export const tagihanRekapService = {
  async list(filter: TagihanRekapFilterInput): Promise<TagihanRekapListResult> {
    const page = filter.page ?? PAGINATION.DEFAULT_PAGE
    const limit = filter.limit ?? PAGINATION.DEFAULT_LIMIT
    const cte = await buildRowsCte(filter)
    if (!cte) return { items: [], page, limit, total: 0, totalPages: 1, ringkasan: [] }

    const [rows, ring] = await Promise.all([
      prisma.$queryRaw<RawRow[]>(
        Prisma.sql`${cte} SELECT * FROM hasil ORDER BY ${orderBySql(filter.sortBy, filter.sortOrder)} LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      ),
      ringkasan(cte),
    ])
    const total = ring.reduce((s, r) => s + r.jumlah, 0)
    return {
      items: rows.map(toDto),
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      ringkasan: ring,
    }
  },

  /** Semua baris sesuai filter (untuk ekspor), tanpa pembagian halaman. */
  async listAll(
    filter: TagihanRekapFilterInput,
  ): Promise<{ items: TagihanRekapDto[]; ringkasan: TagihanRekapRingkasan[] }> {
    const cte = await buildRowsCte(filter)
    if (!cte) return { items: [], ringkasan: [] }
    const [rows, ring] = await Promise.all([
      prisma.$queryRaw<RawRow[]>(
        Prisma.sql`${cte} SELECT * FROM hasil ORDER BY ${orderBySql(filter.sortBy, filter.sortOrder)}`,
      ),
      ringkasan(cte),
    ])
    return { items: rows.map(toDto), ringkasan: ring }
  },
}
