'use client';

import { Loader2, UserCog } from 'lucide-react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { FormFieldWrapper } from '@/components/forms/form-field-wrapper';
import { PageHeader } from '@/components/layouts/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, errorMessage } from '@/components/feedback/error-state';
import { ROLES } from '@/core/constants';
import { settingsToMap, useSettings, useUpdateSettings } from '@/hooks/use-settings';
import { HttpError } from '@/lib/http';
import { SETTING_KEYS, type SettingKey } from '@/lib/validators/setting.schema';

type SettingField = {
  key: SettingKey;
  label: string;
  hint?: string;
};

const FIELDS: SettingField[] = [
  { key: 'school.name', label: 'Nama Sekolah' },
  { key: 'school.address', label: 'Alamat Sekolah' },
  { key: 'school.npsn', label: 'NPSN' },
  { key: 'school.headmaster', label: 'Kepala Sekolah' },
  {
    key: 'pdf.header_title',
    label: 'Judul di Kop PDF',
    hint: 'Muncul di bagian atas laporan PDF per rombel.',
  },
];

function asString(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  return JSON.stringify(value);
}

export default function SistemPage() {
  const { data: session, status } = useSession();
  const isAdmin = session?.user?.role === ROLES.SUPER_ADMIN;
  const { data, isLoading, isError, error, refetch, isFetching } = useSettings(isAdmin);
  const update = useUpdateSettings();
  /** Form hanya boleh disimpan setelah nilai dari server berhasil dimuat. */
  const [loaded, setLoaded] = useState(false);
  const [values, setValues] = useState<Record<SettingKey, string>>(() => {
    const init: Record<SettingKey, string> = {
      'school.name': '',
      'school.address': '',
      'school.npsn': '',
      'school.headmaster': '',
      'pdf.header_title': '',
    };
    return init;
  });

  useEffect(() => {
    if (data) {
      const map = settingsToMap(data);
      setValues({
        'school.name': asString(map['school.name']),
        'school.address': asString(map['school.address']),
        'school.npsn': asString(map['school.npsn']),
        'school.headmaster': asString(map['school.headmaster']),
        'pdf.header_title': asString(map['pdf.header_title']),
      });
      setLoaded(true);
    }
  }, [data]);

  async function handleSave() {
    // Jangan pernah menyimpan form yang belum terisi dari server — itu akan
    // menimpa pengaturan yang ada dengan nilai kosong.
    if (!loaded || isError) return;
    try {
      await update.mutateAsync({
        items: SETTING_KEYS.map((k) => ({ key: k, value: values[k] ?? '' })),
      });
      toast.success('Pengaturan sistem disimpan.');
    } catch (err) {
      const msg = err instanceof HttpError ? err.message : 'Gagal menyimpan pengaturan.';
      toast.error(msg);
    }
  }

  if (status !== 'loading' && !isAdmin) {
    return (
      <div className="space-y-6">
        <PageHeader title="Sistem" description="Identitas sekolah untuk kop laporan PDF." />
        <Card>
          <CardContent className="py-10 text-center text-sm text-slate-600">
            Pengaturan sistem hanya dapat dilihat dan diubah oleh Super Admin.
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Sistem" description="Identitas sekolah untuk kop laporan PDF." />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Identitas Sekolah</CardTitle>
          <CardDescription>Dipakai di kop laporan dan kwitansi PDF.</CardDescription>
        </CardHeader>
        <CardContent>
          {isError ? (
            <ErrorState
              title="Pengaturan gagal dimuat"
              message={
                errorMessage(error) ??
                'Form tidak ditampilkan supaya pengaturan yang ada tidak tertimpa nilai kosong.'
              }
              onRetry={() => void refetch()}
              isRetrying={isFetching}
            />
          ) : isLoading || status === 'loading' || !loaded ? (
            <div className="space-y-4" aria-busy="true">
              {FIELDS.map((f) => (
                <div key={f.key} className="space-y-2">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-9 w-full" />
                </div>
              ))}
            </div>
          ) : (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void handleSave();
              }}
            >
              {FIELDS.map((f) => (
                <FormFieldWrapper key={f.key} label={f.label} hint={f.hint}>
                  <Input
                    value={values[f.key]}
                    onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                  />
                </FormFieldWrapper>
              ))}
              <div className="flex justify-end">
                <Button type="submit" disabled={update.isPending}>
                  {update.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : null}
                  Simpan pengaturan
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <Separator />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Penempatan Kelas</CardTitle>
          <CardDescription>
            Daftar rombel dan penempatan siswa ke rombel dikelola di halaman Rombel.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href="/rombel">
              <UserCog className="mr-2 h-4 w-4" aria-hidden="true" />
              Buka halaman Rombel
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
