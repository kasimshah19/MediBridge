import { useState, useMemo } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Mail, Lock, Eye, EyeOff, ArrowRight, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import AuthLayout from '../../layouts/AuthLayout';
import Button from '../../components/ui/Button';
import { useAuth, getDashboardPathForUser } from '../../context/AuthContext';
import usePageMeta from '../../hooks/usePageMeta';
import usePublicConfig from '../../hooks/usePublicConfig';
import { getApiErrorMessage } from '../../utils/apiError';

export default function Login() {
  const { t } = useTranslation(['auth', 'common', 'errors']);
  usePageMeta({ title: t('auth:login.pageTitle'), noIndex: true });

  const loginSchema = useMemo(
    () =>
      z.object({
        email: z
          .string({ required_error: t('auth:login.validation.emailRequired') })
          .trim()
          .email(t('auth:login.validation.emailInvalid')),
        password: z
          .string({ required_error: t('auth:login.validation.passwordRequired') })
          .min(1, t('auth:login.validation.passwordEmpty')),
        rememberMe: z.boolean().optional().default(false),
      }),
    [t]
  );

  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const { login } = useAuth();
  const { config } = usePublicConfig();
  const rememberMeDays = config?.rememberMeDays;
  const navigate = useNavigate();
  const location = useLocation();

  const searchParams = new URLSearchParams(location.search);
  const isExpired = searchParams.get('expired') === '1';
  const stateFrom = location.state?.from
    ? `${location.state.from.pathname || ''}${location.state.from.search || ''}`
    : '';
  const rawNext = searchParams.get('next') || stateFrom || '';
  const safeNext =
    rawNext.startsWith('/') && !rawNext.startsWith('//') && !rawNext.startsWith('/\\')
      ? rawNext
      : '';

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
      rememberMe: false,
    },
  });

  const onSubmit = async (values) => {
    setAuthError('');
    try {
      const user = await login({
        email: values.email.trim(),
        password: values.password.trim(),
        rememberMe: Boolean(values.rememberMe),
      });
      toast.success(t('auth:login.signedInToast', { name: user.name }));
      const targetPath = safeNext || getDashboardPathForUser(user);
      navigate(targetPath, { replace: true });
    } catch (err) {
      setAuthError(getApiErrorMessage(err, t('auth:login.fallbackError')));
    }
  };

  return (
    <AuthLayout
      artwork="signin"
      heading={t('auth:login.heading')}
      subheading={t('auth:login.subheading')}
    >
      {/* Session Expired Notice */}
      {isExpired && !authError && (
        <div className="mb-5 p-3 rounded-lg bg-[#FFFBEB] border border-[#B45309]/20 text-xs text-[#92400E] flex items-center gap-2">
          <AlertCircle size={16} strokeWidth={1.5} className="text-[#B45309] shrink-0" />
          <span>{t('auth:login.sessionExpired')}</span>
        </div>
      )}

      {/* Inline Auth / Lockout Error Banner */}
      {authError && (
        <div className="mb-5 p-3.5 rounded-lg bg-[#FEF2F2] border border-[#DC2626]/20 text-xs text-[#991B1B] flex items-start gap-2.5">
          <AlertCircle size={16} strokeWidth={1.5} className="text-[#DC2626] shrink-0 mt-0.5" />
          <div className="flex-1 leading-relaxed">{authError}</div>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {/* Email Field */}
        <div>
          <label htmlFor="signin-email" className="block text-[13px] font-medium text-[#171717] mb-1.5">
            {t('auth:login.emailLabel')}
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-muted">
              <Mail size={16} strokeWidth={1.5} />
            </div>
            <input
              id="signin-email"
              type="email"
              autoComplete="email"
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? 'signin-email-error' : undefined}
              {...register('email')}
              placeholder={t('auth:login.emailPlaceholder')}
              className={`w-full h-10 pl-9 pr-3 rounded-lg border bg-white text-sm text-[#171717] placeholder:text-text-muted transition-[border-color] duration-150 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 ${
                errors.email
                  ? 'border-[#DC2626]'
                  : 'border-neutral-900/12 hover:border-neutral-900/25'
              }`}
            />
          </div>
          {errors.email && (
            <p id="signin-email-error" className="mt-1 text-xs text-[#DC2626]">{errors.email.message}</p>
          )}
        </div>

        {/* Password Field */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="signin-password" className="block text-[13px] font-medium text-[#171717]">
              {t('auth:login.passwordLabel')}
            </label>
            <Link
              to="/forgot-password"
              className="text-xs font-medium text-[#0F766E] hover:text-[#115E59] hover:underline"
            >
              {t('auth:login.forgotPassword')}
            </Link>
          </div>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-muted">
              <Lock size={16} strokeWidth={1.5} />
            </div>
            <input
              id="signin-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={errors.password ? 'signin-password-error' : undefined}
              {...register('password')}
              placeholder={t('auth:login.passwordPlaceholder')}
              className={`w-full h-10 pl-9 pr-9 rounded-lg border bg-white text-sm text-[#171717] placeholder:text-text-muted transition-[border-color] duration-150 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 ${
                errors.password
                  ? 'border-[#DC2626]'
                  : 'border-neutral-900/12 hover:border-neutral-900/25'
              }`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-text-muted hover:text-[#171717] transition-colors"
              aria-label={t('auth:login.togglePasswordAria')}
            >
              {showPassword ? <EyeOff size={16} strokeWidth={1.5} /> : <Eye size={16} strokeWidth={1.5} />}
            </button>
          </div>
          {errors.password && (
            <p id="signin-password-error" className="mt-1 text-xs text-[#DC2626]">{errors.password.message}</p>
          )}
        </div>

        {/* Remember Me Checkbox */}
        <div className="space-y-1 pt-1">
          <label
            htmlFor="signin-remember-me"
            className="inline-flex items-center gap-2 cursor-pointer select-none min-h-[36px]"
          >
            <input
              id="signin-remember-me"
              type="checkbox"
              aria-describedby="signin-remember-help"
              {...register('rememberMe')}
              className="w-4 h-4 rounded text-[#0F766E] border-neutral-300 focus:ring-[#0F766E]/30"
            />
            <span className="text-xs font-medium text-[#171717]">
              {rememberMeDays
                ? t('auth:login.rememberMeDays', { days: rememberMeDays })
                : t('auth:login.rememberMeDevice')}
            </span>
          </label>
          <p id="signin-remember-help" className="text-[11px] text-[#737373] leading-snug pl-6">
            {rememberMeDays
              ? t('auth:login.rememberHelpDays', { days: rememberMeDays })
              : t('auth:login.rememberHelpDevice')}
          </p>
        </div>

        {/* Sign In Submit Button */}
        <div className="pt-2">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={isSubmitting}
            className="w-full"
          >
            <span>{t('auth:login.submit')}</span>
            <ArrowRight size={16} strokeWidth={1.5} />
          </Button>
        </div>

        {/* Create Account Divider & Link */}
        <div className="pt-4 text-center">
          <p className="text-xs text-[#525252]">
            {t('auth:login.noAccount')}{' '}
            <Link
              to="/register"
              className="font-medium text-[#0F766E] hover:text-[#115E59] hover:underline"
            >
              {t('auth:login.createAccount')}
            </Link>
          </p>
        </div>
      </form>
    </AuthLayout>
  );
}
