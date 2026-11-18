'use client';

import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { PageHeader } from '@/components/layouts/page-header';
import { SiswaForm } from '@/components/forms/siswa-form';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useSiswaDetail, useUpdateSiswa } from '@/hooks/use-siswa';
import { HttpError } from '@/lib/http';

export default function SiswaEditPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params?.id;

  const { data, isLoading, isError, error, refetch } = useSiswaDetail(id);
  const updateSiswa = useUpdateSiswa();

  if (!id) return null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ubah Data Siswa"
        description={
          data
            ? `${data.nama} (NIS ${data.nis}). Kelas diubah dari halaman detail siswa → Pindah Rombel.`
            : 'Perbarui data siswa.'
        }
      />
      <Card>
        <CardContent className="pt-6">
          {isError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
            >
              <span>
                {error instanceof Error ? error.message : 'Gagal memuat data siswa.'} Data belum
                bisa diubah.
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => router.back()}>
                  Kembali
                </Button>
                <Button variant="outline" size="sm" onClick={() => void refetch()}>
                  Coba lagi
                </Button>
              </div>
            </div>
          ) : isLoading || !data ? (
            <div className="space-y-4">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : (
            <SiswaForm
              isSubmitting={updateSiswa.isPending}
              onCancel={() => router.back()}
              submitLabel="Simpan perubahan"
              defaultValues={{
                nis: data.nis,
                nama: data.nama,
                angkatan: data.angkatan,
                jenisKelamin: data.jenisKelamin,
                statusSiswa: data.statusSiswa,
                alamat: data.alamat ?? '',
                kontakOrtu: data.kontakOrtu ?? '',
                catatan: data.catatan ?? '',
              }}
              onSubmit={async (values) => {
                try {
                  await updateSiswa.mutateAsync({ id, input: values });
                  toast.success('Siswa diperbarui.');
                  router.push(`/siswa/${id}`);
                } catch (err) {
                  const msg = err instanceof HttpError ? err.message : 'Gagal memperbarui siswa.';
                  toast.error(msg);
                }
              }}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
