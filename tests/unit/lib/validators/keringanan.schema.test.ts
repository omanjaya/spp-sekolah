import { describe, expect, it } from 'vitest'

import {
  keringananBulkDeleteSchema,
  keringananCheckSchema,
  keringananFilterSchema,
} from '@/lib/validators/keringanan.schema'
import { enrollmentPindahSchema } from '@/lib/validators/enrollment.schema'

describe('keringananBulkDeleteSchema', () => {
  it('menerima daftar id', () => {
    const r = keringananBulkDeleteSchema.parse({ ids: ['kr_anakguru_26600_2026_07'] })
    expect(r.dryRun).toBe(false)
    expect(r.ids).toHaveLength(1)
  })

  it('menerima kriteria siswa + jenis + alasan (boleh null)', () => {
    const r = keringananBulkDeleteSchema.parse({
      match: { siswaId: 'siswa_2027_26600', jenis: 'LAINNYA', alasan: null },
      dryRun: true,
    })
    expect(r.match?.alasan).toBeNull()
    expect(r.dryRun).toBe(true)
  })

  it('menolak bila tidak ada ids maupun match', () => {
    expect(keringananBulkDeleteSchema.safeParse({}).success).toBe(false)
  })

  it('menolak bila ids dan match dikirim bersamaan', () => {
    const r = keringananBulkDeleteSchema.safeParse({
      ids: ['a1'],
      match: { siswaId: 's1', jenis: 'OSN', alasan: null },
    })
    expect(r.success).toBe(false)
  })

  it('menolak daftar id kosong', () => {
    expect(keringananBulkDeleteSchema.safeParse({ ids: [] }).success).toBe(false)
  })
})

describe('keringananCheckSchema', () => {
  it('membatasi 60 bulan', () => {
    const periods = Array.from({ length: 61 }, (_, i) => ({ year: 2026, month: (i % 12) + 1 }))
    expect(keringananCheckSchema.safeParse({ siswaIds: ['s1'], periods }).success).toBe(false)
  })
})

describe('keringananFilterSchema', () => {
  it('menerima siswaId dan search', () => {
    const r = keringananFilterSchema.parse({ siswaId: 'siswa_2027_26600', search: ' 266 ' })
    expect(r.siswaId).toBe('siswa_2027_26600')
    expect(r.search).toBe('266')
  })
})

describe('enrollmentPindahSchema', () => {
  it('mewajibkan rombel tujuan', () => {
    expect(enrollmentPindahSchema.safeParse({ rombelId: '' }).success).toBe(false)
    expect(enrollmentPindahSchema.parse({ rombelId: 'rom_2027_XI_12' }).rombelId).toBe(
      'rom_2027_XI_12',
    )
  })
})
