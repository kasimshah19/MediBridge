import { useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Lock, Eye, EyeOff, ArrowRight, AlertCircle, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import AuthLayout from '../../layouts/AuthLayout';
import Button from '../../components/ui/Button';
import { resetPassword } from '../../api/auth.api';

const passwordPolicy = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .regex(/[A-Z]/, 'Must contain at least one letter')
  .regex(/[a-z]/, 'Must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Must contain at least one number');

const resetSchema = z
  .object({
    password: passwordPolicy,
    confirmPassword: z.string({ required_error: 'Please confirm your password' }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export default function ResetPassword() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [apiError, setApiError] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(resetSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const watchedPassword = watch('password', '');

  const getPasswordStrength = (pwd) => {
    let score = 0;
    if (pwd.length >= 8) score++;
    if (/[A-Z]/.test(pwd)) score++;
    if (/[a-z]/.test(pwd)) score++;
    if (/[0-9]/.test(pwd)) score++;
    if (/[^A-Za-z0-9]/.test(pwd)) score++;

    if (score <= 2) return { label: 'Weak', percent: 33, color: 'bg-rose-500' };
    if (score <= 4) return { label: 'Medium', percent: 66, color: 'bg-amber-500' };
    return { label: 'Strong', percent: 100, color: 'bg-emerald-500' };
  };

  const strength = getPasswordStrength(watchedPassword);

  const onSubmit = async (values) => {
    setApiError('');
    try {
      await resetPassword(token, values);
      setIsSuccess(true);
      toast.success('Password updated successfully!');
      setTimeout(() => {
        navigate('/login', { replace: true });
      }, 2000);
    } catch (err) {
      setApiError(
        err.response?.data?.message || 'Password reset link is invalid or has expired.'
      );
    }
  };

  return (
    <AuthLayout
      heading="Set a new password"
      subheading="Choose a new password for your MediBridge account"
    >
      {apiError && (
        <div className="mb-5 p-3.5 rounded-lg bg-[#FEF2F2] border border-[#DC2626]/20 text-xs text-[#991B1B] flex items-start gap-2.5">
          <AlertCircle size={16} strokeWidth={1.5} className="text-[#DC2626] shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-medium">{apiError}</p>
            <Link
              to="/forgot-password"
              className="mt-1.5 inline-block text-[#0F766E] font-medium hover:underline"
            >
              Request a new reset link
            </Link>
          </div>
        </div>
      )}

      {isSuccess ? (
        <div className="text-center py-6 space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[#F0FDF4] text-success border border-[#16A34A]/20 flex items-center justify-center mx-auto">
            <CheckCircle2 size={22} strokeWidth={1.5} />
          </div>
          <h4 className="text-base font-medium text-[#171717]">
            Password updated
          </h4>
          <p className="text-xs text-[#525252]">
            Redirecting to sign in with your updated credentials
          </p>
          <div className="pt-2">
            <Link to="/login">
              <Button variant="primary" size="md">
                Sign in
              </Button>
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label htmlFor="reset-password" className="block text-[13px] font-medium text-[#171717] mb-1.5">
              New password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-muted">
                <Lock size={16} strokeWidth={1.5} />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                id="reset-password"
                autoComplete="new-password"
                aria-invalid={!!errors.password}
                aria-describedby={errors.password ? "reset-password-error" : undefined}
                {...register('password')}
                placeholder="Minimum 8 characters"
                className={`w-full h-10 pl-9 pr-9 rounded-lg border bg-white text-sm text-[#171717] placeholder:text-text-muted focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 ${
                  errors.password ? 'border-[#DC2626]' : 'border-neutral-900/12 hover:border-neutral-900/25'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-text-muted hover:text-[#171717]"
              >
                {showPassword ? <EyeOff size={16} strokeWidth={1.5} /> : <Eye size={16} strokeWidth={1.5} />}
              </button>
            </div>
            {errors.password && (
              <p id="reset-password-error" role="alert" className="mt-1 text-xs text-[#DC2626]">{errors.password.message}</p>
            )}
          </div>

          {watchedPassword && (
            <div className="p-2.5 rounded-lg bg-[#FAFAFA] border border-neutral-900/8 space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-text-muted">Strength</span>
                <span className="font-medium text-[#171717]">{strength.label}</span>
              </div>
              <div className="h-1 w-full bg-neutral-200 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${strength.color}`}
                  style={{ width: `${strength.percent}%` }}
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="reset-confirmPassword" className="block text-[13px] font-medium text-[#171717] mb-1.5">
              Confirm new password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-muted">
                <Lock size={16} strokeWidth={1.5} />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                id="reset-confirmPassword"
                autoComplete="new-password"
                aria-invalid={!!errors.confirmPassword}
                aria-describedby={errors.confirmPassword ? "reset-confirmPassword-error" : undefined}
                {...register('confirmPassword')}
                placeholder="Re-enter new password"
                className={`w-full h-10 pl-9 pr-3 rounded-lg border bg-white text-sm text-[#171717] placeholder:text-text-muted focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 ${
                  errors.confirmPassword
                    ? 'border-[#DC2626]'
                    : 'border-neutral-900/12 hover:border-neutral-900/25'
                }`}
              />
            </div>
            {errors.confirmPassword && (
              <p id="reset-confirmPassword-error" role="alert" className="mt-1 text-xs text-[#DC2626]">
                {errors.confirmPassword.message}
              </p>
            )}
          </div>

          <div className="pt-2">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={isSubmitting}
              className="w-full"
            >
              <span>Update password</span>
              <ArrowRight size={16} strokeWidth={1.5} />
            </Button>
          </div>
        </form>
      )}
    </AuthLayout>
  );
}

