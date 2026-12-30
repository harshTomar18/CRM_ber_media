import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useNavigate, Navigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthProvider';
import { ROLE_HOME } from '../../../constants/roles';
import { Input } from '../../../components/ui/Input';
import { Button } from '../../../components/ui/Button';
import { ThemeToggle } from '../../../components/ui/ThemeToggle';
import { extractErrorMessage } from '../../../utils/format';

const schema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) });

  if (user) return <Navigate to={ROLE_HOME[user.role] || '/'} replace />;

  const onSubmit = async (values) => {
    setServerError('');
    try {
      const signedIn = await login(values);
      navigate(ROLE_HOME[signedIn.role] || '/', { replace: true });
    } catch (err) {
      setServerError(extractErrorMessage(err, 'Invalid email or password'));
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 relative">
      <div className="fixed top-4 right-4 z-20">
        <ThemeToggle showLabel />
      </div>
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div
            className="liquid-brand-glow inline-flex items-center justify-center rounded-2xl px-6 py-3.5 ring-1 ring-white/40 mb-5"
            style={{ backgroundColor: 'rgba(255, 255, 255, 0.96)' }}
          >
            <img
              src="/logo.webp"
              alt="BER Services Private Limited"
              className="h-14 w-auto object-contain"
            />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Sign in to BER CRM</h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">Multi-website lead capture & sales management platform</p>
        </div>

        <div className="liquid-glass-strong rounded-3xl p-6 sm:p-8">
          {serverError && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {serverError}
            </div>
          )}
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Input
              label="Email address"
              type="email"
              placeholder="name@company.com"
              autoComplete="email"
              error={errors.email?.message}
              {...register('email')}
            />
            <Input
              label="Password"
              type="password"
              placeholder="Enter your password"
              autoComplete="current-password"
              error={errors.password?.message}
              {...register('password')}
            />
            <Button type="submit" loading={isSubmitting} icon={Lock} className="w-full" size="lg">
              Sign in
            </Button>
          </form>
        </div>

        <p className="mt-6 text-center text-xs text-slate-400">
          Access is provisioned by your system administrator.
        </p>
      </div>
    </div>
  );
}
