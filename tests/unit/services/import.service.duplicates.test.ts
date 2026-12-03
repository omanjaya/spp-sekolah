import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({
  prisma: {
    siswa: { findMany: vi.fn() },
    pembayaran: { findMany: vi.fn() },
  },
}))
vi.mock('@/repositories/import-batch.repo', () => ({
  importBatchRepo: { findByFileHash: vi.fn().mockResolvedValue(null) },
}))
vi.mock('@/repositories/audit-log.repo', () => ({ auditLogRepo: { create: vi.fn() } }))

import { prisma } from '@/lib/db'
import { importService } from '@/services/import.service'
import type { ParsedRow, ParseResult } from '@/lib/excel/asik-parser'

function row(rowIndex: number, o: Partial<ParsedRow>): ParsedRow {
  return {
    rowIndex,
    instansi: null,
    nis: '26290',
    nama: 'SISWA A',
    kelas: null,
    rombelNomor: null,
    periodYear: 2026,
    periodMonth: 10,
    amount: 350000,
    biayaAdm: 0,
    tanggalTransaksi: new Date('2026-11-21T17:54:14Z'),
    statusBayar: 'LUNAS',
    noBukti: `B${rowIndex}`,
    kodeCabang: null,
    tellerUser: null,
    statusReversal: null,
    errors: [],
    raw: {},
    ...o,
  }
}

function parse(rows: ParsedRow[]): ParseResult {
  return { fileHash: 'h', fileName: 'f.xlsx', fileSize: 1, sheetName: null, totalRows: rows.length, rows, errors: [] }
}

const siswaFind = prisma.siswa.findMany as unknown as ReturnType<typeof vi.fn>
const bayarFind = prisma.pembayaran.findMany as unknown as ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.clearAllMocks()
  siswaFind.mockResolvedValue([{ id: 's1', nis: '26290' }])
  bayarFind.mockResolvedValue([])
})

describe('importService preview — duplikat di dalam satu file', () => {
  it('siswa + periode sama dua kali → baris kedua DUPLIKAT_PERIODE roll-forward', async () => {
    const res = await importService.registerPreview(
      parse([row(0, { noBukti: 'X1' }), row(1, { noBukti: 'X2' })]),
      'IMPORT_EXCEL',
    )
    expect(res.rows[0]!.status).toBe('BARU')
    expect(res.rows[1]!.status).toBe('DUPLIKAT_PERIODE')
    expect(res.rows[1]!.defaultAction).toBe('roll_forward')
    expect(res.rows[1]!.conflictPembayaranId).toBeNull()
    expect(res.rows[1]!.duplicateOfRowIndex).toBe(0)
    expect(res.counts).toMatchObject({ BARU: 1, DUPLIKAT_PERIODE: 1 })
  })

  it('no. bukti sama dua kali → baris kedua DUPLIKAT_NO_BUKTI (dilewati)', async () => {
    const res = await importService.registerPreview(
      parse([row(0, { noBukti: 'X1' }), row(1, { noBukti: 'X1', periodMonth: 11 })]),
      'IMPORT_EXCEL',
    )
    expect(res.rows[0]!.status).toBe('BARU')
    expect(res.rows[1]!.status).toBe('DUPLIKAT_NO_BUKTI')
    expect(res.rows[1]!.duplicateOfRowIndex).toBe(0)
  })

  it('periode berbeda tetap BARU semua', async () => {
    const res = await importService.registerPreview(
      parse([row(0, { periodMonth: 10 }), row(1, { periodMonth: 11 })]),
      'IMPORT_EXCEL',
    )
    expect(res.rows.map((r) => r.status)).toEqual(['BARU', 'BARU'])
    expect(res.rows.map((r) => r.duplicateOfRowIndex)).toEqual([null, null])
  })

  it('bentrok dengan DB tetap pakai conflictPembayaranId (bisa "Ganti")', async () => {
    bayarFind.mockImplementation(async (args: { where: { noBukti?: unknown } }) =>
      args.where.noBukti
        ? []
        : [{ id: 'p-lama', siswaId: 's1', periodYear: 2026, periodMonth: 10, noBukti: 'LAMA' }],
    )
    const res = await importService.registerPreview(
      parse([row(0, { noBukti: 'X1' }), row(1, { noBukti: 'X2' })]),
      'IMPORT_EXCEL',
    )
    expect(res.rows.map((r) => r.status)).toEqual(['DUPLIKAT_PERIODE', 'DUPLIKAT_PERIODE'])
    expect(res.rows.map((r) => r.conflictPembayaranId)).toEqual(['p-lama', 'p-lama'])
  })

  it('baris tidak valid tidak dianggap "baris pertama"', async () => {
    const res = await importService.registerPreview(
      parse([
        row(0, { noBukti: 'X1', errors: [{ field: 'x', message: 'rusak' }] }),
        row(1, { noBukti: 'X1' }),
      ]),
      'IMPORT_EXCEL',
    )
    expect(res.rows.map((r) => r.status)).toEqual(['INVALID', 'BARU'])
  })
})
