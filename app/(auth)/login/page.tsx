'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { GraduationCap, Loader2, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/forms/password-input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { loginSchema, type LoginInput } from '@/lib/validators';

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Hanya izinkan path internal — cegah open redirect ke situs phishing
  // (mis. ?callbackUrl=https://evil.tld atau //evil.tld).
  const rawCallback = searchParams.get('callbackUrl') ?? '/';
  const callbackUrl =
    rawCallback.startsWith('/') && !rawCallback.startsWith('//') && !rawCallback.startsWith('/\\')
      ? rawCallback
      : '/';
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginInput) => {
    setServerError(null);
    let result: Awaited<ReturnType<typeof signIn>> | undefined;
    try {
      result = await signIn('credentials', {
        email: values.email,
        password: values.password,
        redirect: false,
      });
    } catch {
      setServerError(
        'Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi.',
      );
      return;
    }
    if (!result || result.error) {
      // Sengaja tidak membedakan penyebabnya (keamanan): server juga tidak
      // membocorkan apakah email terdaftar atau akun dinonaktifkan.
      setServerError(
        result?.status && result.status >= 500
          ? 'Server sedang bermasalah. Coba lagi beberapa saat lagi.'
          : 'Email atau kata sandi salah, atau akun Anda dinonaktifkan. Setelah beberapa kali gagal, tunggu beberapa menit sebelum mencoba lagi.',
      );
      return;
    }
    router.push(callbackUrl);
    router.refresh();
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-12">
      <Card className="w-full max-w-md border-slate-200 shadow-sm">
        <CardHeader className="items-center text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-slate-900 text-white">
            <GraduationCap className="h-6 w-6" aria-hidden="true" />
          </div>
          <CardTitle className="text-2xl font-semibold tracking-tight">SMAN 1 Denpasar</CardTitle>
          <CardDescription>Masuk ke Sistem Pembayaran Sumbangan Komite</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
            {serverError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{serverError}</span>
              </div>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="nama@sekolah.id"
                aria-invalid={!!errors.email}
                aria-describedby={errors.email ? 'email-error' : undefined}
                {...register('email')}
              />
              {errors.email ? (
                <p id="email-error" className="text-xs text-destructive">
                  {errors.email.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Kata Sandi</Label>
              <PasswordInput
                id="password"
                autoComplete="current-password"
                placeholder="Masukkan kata sandi"
                aria-invalid={!!errors.password}
                aria-describedby={errors.password ? 'password-error' : undefined}
                {...register('password')}
              />
              {errors.password ? (
                <p id="password-error" className="text-xs text-destructive">
                  {errors.password.message}
                </p>
              ) : null}
            </div>

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  Memproses…
                </>
              ) : (
                'Masuk'
              )}
            </Button>
            <p className="text-center text-xs text-slate-500">
              Lupa kata sandi? Hubungi Super Admin sekolah untuk mengatur ulang kata sandi Anda.
            </p>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
