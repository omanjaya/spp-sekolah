import { PassThrough } from 'node:stream'

import ExcelJS from 'exceljs'
import { NextResponse, type NextRequest } from 'next/server'

import { requireRole } from '@/lib/api-handler'
import { ROLES } from '@/core/constants'
import { tagihanRekapFilterSchema } from '@/lib/validators/tagihan-rekap.schema'
import { tagihanRekapService } from '@/services/tagihan-rekap.service'
import { auditLogRepo } from '@/repositories/audit-log.repo'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

const STATUS_LABEL: Record<string, string> = {
  TERBAYAR: 'Terbayar',
  BELUM: 'Belum terbayar',
  KERINGANAN: 'Keringanan',
  PELUNASAN: 'Pelunasan',
}

/**
 * tanggalTransaksi disimpan sebagai jam WITA apa adanya (tanpa zona waktu),
 * jadi dibaca lewat komponen UTC supaya tidak bergeser.
 */
function fmtDate(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`
}

export async function GET(req: NextRequest): Promise<Response> {
  const actor = await requireRole([ROLES.SUPER_ADMIN, ROLES.BENDAHARA, ROLES.TU])
  const params = tagihanRekapFilterSchema.parse(
    Object.fromEntries(req.nextUrl.searchParams.entries()),
  )
  const { limit: _l, page: _p, ...rest } = params
  void _l; void _p
  const { items, ringkasan } = await tagihanRekapService.listAll(params)

  // Penulis streaming: baris langsung ditulis lalu dilepas dari memori. Rekap tanpa
  // filter bisa >100 ribu baris; workbook biasa memakan >2 GB dan melewati batas
  // memori container.
  const chunks: Buffer[] = []
  const sink = new PassThrough()
  sink.on('data', (c: Buffer) => chunks.push(c))
  const done = new Promise<void>((resolve, reject) => {
    sink.on('end', resolve)
    sink.on('error', reject)
  })

  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: sink,
    useStyles: true,
    useSharedStrings: false,
  })
  wb.creator = 'Sistem Pembayaran Sumbangan Komite SMAN 1 Denpasar'
  wb.created = new Date()

  const ws = wb.addWorksheet('Semua Tagihan', { views: [{ state: 'frozen', ySplit: 1 }] })
  ws.columns = [
    { header: 'Instansi', key: 'instansi', width: 20 },
    { header: 'No. Tagihan', key: 'nis', width: 12 },
    { header: 'Nama', key: 'nama', width: 40 },
    { header: 'Angkatan', key: 'angkatan', width: 10 },
    { header: 'Kelas', key: 'kelas', width: 8 },
    { header: 'Rombel', key: 'rombel', width: 12 },
    { header: 'Tahun', key: 'tahun', width: 8 },
    { header: 'Bulan', key: 'bulan', width: 8 },
    { header: 'Periode', key: 'periode', width: 16 },
    { header: 'Tagihan', key: 'amount', width: 14, style: { numFmt: '#,##0' } },
    { header: 'Status', key: 'status', width: 16 },
    { header: 'Masih Ditagih BPD', key: 'bpd', width: 18 },
    { header: 'Tanggal Transaksi', key: 'tgl', width: 22 },
    { header: 'Kode Cabang', key: 'cabang', width: 12 },
    { header: 'User', key: 'teller', width: 14 },
    { header: 'No. Bukti', key: 'noBukti', width: 20 },
    { header: 'Catatan', key: 'catatan', width: 34 },
  ]
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 17 } }
  const head = ws.getRow(1)
  head.font = { bold: true }
  head.commit()

  for (const r of items) {
    ws.addRow({
      instansi: 'SMAN_1_DENPASAR',
      nis: r.siswa.nis,
      nama: r.siswa.nama,
      angkatan: r.siswa.angkatan ?? '',
      kelas: r.rombel?.grade ?? '',
      rombel: r.rombel?.kode ?? '',
      tahun: r.periodYear,
      bulan: r.periodMonth,
      periode: `${MONTHS_ID[r.periodMonth - 1] ?? ''} ${r.periodYear}`,
      amount: r.amount,
      status: STATUS_LABEL[r.statusBayar] ?? r.statusBayar,
      bpd: r.ditagihBpd ? 'Ya' : 'Tidak',
      tgl: fmtDate(r.tanggalTransaksi),
      cabang: r.kodeCabang ?? '',
      teller: r.tellerUser ?? '',
      noBukti: r.noBukti ?? '',
      catatan: r.catatan ?? '',
    }).commit()
  }
  ws.commit()

  // Sheet ringkasan per status
  const rs = wb.addWorksheet('Ringkasan')
  rs.columns = [
    { header: 'Status', key: 'status', width: 20 },
    { header: 'Jumlah Tagihan', key: 'jumlah', width: 16, style: { numFmt: '#,##0' } },
    { header: 'Nominal', key: 'nominal', width: 20, style: { numFmt: '#,##0' } },
  ]
  const rsHead = rs.getRow(1)
  rsHead.font = { bold: true }
  rsHead.commit()
  for (const s of ['TERBAYAR', 'BELUM', 'KERINGANAN', 'PELUNASAN']) {
    const x = ringkasan.find((r) => r.status === s)
    rs.addRow({ status: STATUS_LABEL[s], jumlah: x?.jumlah ?? 0, nominal: x?.nominal ?? 0 }).commit()
  }
  const tot = rs.addRow({
    status: 'Total',
    jumlah: ringkasan.reduce((a, r) => a + r.jumlah, 0),
    nominal: ringkasan.reduce((a, r) => a + r.nominal, 0),
  })
  tot.font = { bold: true }
  tot.commit()
  rs.commit()

  await wb.commit()
  await done
  const buf = Buffer.concat(chunks)

  await auditLogRepo
    .create({
      user: { connect: { id: actor.userId } },
      action: 'EXPORT_REKAP_TAGIHAN_EXCEL',
      entity: 'Pembayaran',
      metadata: { rowCount: items.length, filter: JSON.parse(JSON.stringify(rest)) },
    })
    .catch(() => {})

  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="semua-tagihan-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  })
}
