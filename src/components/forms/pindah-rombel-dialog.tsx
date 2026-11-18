'use client';

import { ArrowRight, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { RombelCombobox, type RombelItem } from '@/components/combobox/rombel-combobox';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { usePindahRombel } from '@/hooks/use-enrollment';
import { HttpError } from '@/lib/http';

export interface PindahRombelTarget {
  siswa: { id: string; nis: string; nama: string };
  enrollment: {
    id: string;
    rombelId: string;
    rombelKode: string;
    tahunAjaranId: string;
    tahunAjaranKode?: string | null;
  };
}

interface PindahRombelDialogProps {
  /** `null` = dialog tertutup. */
  target: PindahRombelTarget | null;
  onOpenChange: (open: boolean) => void;
}

/**
 * Pindahkan satu siswa ke rombel lain di tahun ajaran yang sama.
 * Dipakai di halaman detail siswa dan di daftar anggota rombel.
 */
export function PindahRombelDialog({ target, onOpenChange }: PindahRombelDialogProps) {
  const [tujuan, setTujuan] = useState<RombelItem | null>(null);
  const pindah = usePindahRombel();

  const targetKey = target?.enrollment.id ?? null;
  useEffect(() => {
    setTujuan(null);
  }, [targetKey]);

  if (!target) return null;
  const { siswa, enrollment } = target;
  const tahun = enrollment.tahunAjaranKode ? `tahun ajaran ${enrollment.tahunAjaranKode}` : 'tahun ajaran yang sama';

  async function handleConfirm() {
    if (!tujuan) return;
    try {
      const res = await pindah.mutateAsync({ enrollmentId: enrollment.id, rombelId: tujuan.id });
      toast.success(
        `${siswa.nama} dipindahkan dari ${res.dari} ke ${res.ke}.` +
          (res.tagihanDiperbarui > 0
            ? ` Kelas di ${res.tagihanDiperbarui} tagihan BPD ikut diperbarui.`
            : ''),
      );
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof HttpError ? err.message : 'Gagal memindahkan siswa.');
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !pindah.isPending && onOpenChange(open)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Pindah Rombel</DialogTitle>
          <DialogDescription>
            Pindahkan <span className="font-semibold text-slate-900">{siswa.nama}</span> (NIS{' '}
            <span className="font-mono">{siswa.nis}</span>) ke rombel lain di {tahun}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
            <div className="space-y-2">
              <div className="text-sm font-medium text-slate-900">Rombel sekarang</div>
              <div className="flex h-9 items-center rounded-md border border-slate-200 bg-slate-50 px-3 font-mono text-sm">
                {enrollment.rombelKode}
              </div>
            </div>
            <ArrowRight className="mb-2.5 hidden h-4 w-4 text-slate-400 sm:block" aria-hidden="true" />
            <div className="space-y-2">
              <Label htmlFor="pindah-rombel-tujuan">Rombel tujuan</Label>
              <RombelCombobox
                id="pindah-rombel-tujuan"
                value={tujuan?.id ?? ''}
                onChange={(_id, item) => setTujuan(item)}
                tahunAjaranId={enrollment.tahunAjaranId}
                excludeId={enrollment.rombelId}
                placeholder="Pilih rombel tujuan…"
                disabled={pindah.isPending}
              />
            </div>
          </div>

          {tujuan ? (
            <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700" role="status">
              <span className="font-semibold text-slate-900">{siswa.nama}</span> akan dipindahkan
              dari <span className="font-mono font-semibold">{enrollment.rombelKode}</span> ke{' '}
              <span className="font-mono font-semibold">{tujuan.kode}</span>.
            </p>
          ) : null}

          <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600">
            <li>Riwayat pembayaran, keringanan, dan kelas di tahun ajaran lain tidak berubah.</li>
            <li>
              Kelas pada tagihan BPD siswa ini untuk {tahun} yang sudah ada di menu Tagihan BPD ikut
              diperbarui otomatis.
            </li>
            <li>
              Data di bank baru berubah setelah file tagihan di-download lagi dari menu Tagihan BPD
              dan di-upload ulang ke BPD.
            </li>
            <li>Perpindahan dicatat di Audit Log dan bisa dikembalikan dengan memindahkan lagi.</li>
          </ul>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pindah.isPending}>
            Batal
          </Button>
          <Button onClick={() => void handleConfirm()} disabled={!tujuan || pindah.isPending}>
            {pindah.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {tujuan ? `Pindahkan ke ${tujuan.kode}` : 'Pindahkan'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
