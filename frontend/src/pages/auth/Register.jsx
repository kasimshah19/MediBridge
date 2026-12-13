import { useState, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Heart,
  ShieldCheck,
  Building2,
  Check,
  ArrowRight,
  ArrowLeft,
  Mail,
  Lock,
  Eye,
  EyeOff,
  User,
  Phone,
  MapPin,
  FileBadge,
  Briefcase,
  AlertCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import usePageMeta from '../../hooks/usePageMeta';
import AuthLayout from '../../layouts/AuthLayout';
import Button from '../../components/ui/Button';
import { useAuth, getDashboardPathForUser } from '../../context/AuthContext';
import { normalizeLanguageCode } from '../../i18n';
import { getApiErrorMessage } from '../../utils/apiError';

const phoneRegex = /^[6-9]\d{9}$/;

export default function Register() {
  const { t, i18n } = useTranslation(['auth', 'common']);
  usePageMeta({ title: t('auth:register.pageTitle'), noIndex: true });

  const registerSchema = useMemo(() => {
    const passwordPolicy = z
      .string()
      .min(8, t('auth:register.validation.passwordMin'))
      .regex(/[A-Z]/, t('auth:register.validation.passwordUpper'))
      .regex(/[a-z]/, t('auth:register.validation.passwordLower'))
      .regex(/[0-9]/, t('auth:register.validation.passwordNumber'));

    return z
      .object({
        role: z.enum(['donor', 'pharmacist', 'ngo']),
        name: z.string().trim().min(2, t('auth:register.validation.nameMin')).max(60),
        email: z.string().trim().email(t('auth:register.validation.email')),
        phone: z.string().trim().regex(phoneRegex, t('auth:register.validation.phone')),
        city: z.string().trim().min(2, t('auth:register.validation.city')),
        password: passwordPolicy,
        confirmPassword: z.string().min(1, t('auth:register.validation.confirmRequired')),

        licenseNumber: z.string().trim().optional(),
        pharmacyName: z.string().trim().optional(),
        registrationState: z.string().trim().optional(),
        experienceYears: z.coerce.number().min(0).optional(),

        organizationName: z.string().trim().optional(),
        designation: z.string().trim().optional(),

        terms: z.boolean().refine((val) => val === true, {
          message: t('auth:register.validation.termsRequired'),
        }),
      })
      .refine((data) => data.password === data.confirmPassword, {
        message: t('auth:register.validation.passwordMismatch'),
        path: ['confirmPassword'],
      })
      .refine(
        (data) => {
          if (data.role === 'pharmacist') {
            return Boolean(data.licenseNumber && data.pharmacyName && data.registrationState);
          }
          return true;
        },
        {
          message: t('auth:register.validation.pharmacistRequired'),
          path: ['licenseNumber'],
        }
      )
      .refine(
        (data) => {
          if (data.role === 'ngo') {
            return Boolean(data.organizationName && data.designation);
          }
          return true;
        },
        {
          message: t('auth:register.validation.ngoRequired'),
          path: ['organizationName'],
        }
      );
  }, [t]);

  const [step, setStep] = useState(1);
  const [selectedRole, setSelectedRole] = useState('donor');
  const [showPassword, setShowPassword] = useState(false);
  const [regError, setRegError] = useState('');
  const { register: authRegister } = useAuth();
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      role: 'donor',
      name: '',
      email: '',
      phone: '',
      city: '',
      password: '',
      confirmPassword: '',
      licenseNumber: '',
      pharmacyName: '',
      registrationState: '',
      experienceYears: 0,
      organizationName: '',
      designation: '',
      terms: false,
    },
  });

  const watchedPassword = watch('password', '');

  const getPasswordStrength = (pwd) => {
    let score = 0;
    if (pwd.length >= 8) score++;
    if (/[A-Z]/.test(pwd)) score++;
    if (/[a-z]/.test(pwd)) score++;
    if (/[0-9]/.test(pwd)) score++;
    if (/[^A-Za-z0-9]/.test(pwd)) score++;

    if (score <= 2) return { label: t('auth:register.strength.weak'), percent: 33, color: 'bg-rose-500' };
    if (score <= 4) return { label: t('auth:register.strength.medium'), percent: 66, color: 'bg-amber-500' };
    return { label: t('auth:register.strength.strong'), percent: 100, color: 'bg-emerald-500' };
  };

  const strength = getPasswordStrength(watchedPassword);
  const selectedRoleLabel = t(`common:roles.${selectedRole}`, { defaultValue: selectedRole });

  const roleCards = [
    {
      id: 'donor',
      title: t('auth:register.roles.donor.title'),
      tagline: t('auth:register.roles.donor.tagline'),
      desc: t('auth:register.roles.donor.desc'),
      icon: Heart,
    },
    {
      id: 'pharmacist',
      title: t('auth:register.roles.pharmacist.title'),
      tagline: t('auth:register.roles.pharmacist.tagline'),
      desc: t('auth:register.roles.pharmacist.desc'),
      icon: ShieldCheck,
    },
    {
      id: 'ngo',
      title: t('auth:register.roles.ngo.title'),
      tagline: t('auth:register.roles.ngo.tagline'),
      desc: t('auth:register.roles.ngo.desc'),
      icon: Building2,
    },
  ];

  const handleRoleSelect = (roleId) => {
    setSelectedRole(roleId);
    setValue('role', roleId);
  };

  const onSubmit = async (values) => {
    setRegError('');
    try {
      const preferredLanguage = normalizeLanguageCode(i18n.language);
      const payload =
        preferredLanguage !== 'en-XA' ? { ...values, preferredLanguage } : values;
      const user = await authRegister(payload);
      toast.success(t('auth:register.successToast'));
      const targetPath = getDashboardPathForUser(user);
      navigate(targetPath, { replace: true });
    } catch (err) {
      setRegError(getApiErrorMessage(err, t('auth:register.fallbackError')));
    }
  };

  return (
    <AuthLayout
      artwork="network"
      heading={step === 1 ? t('auth:register.headingStep1') : t('auth:register.headingStep2')}
      subheading={
        step === 1
          ? t('auth:register.subheadingStep1')
          : t('auth:register.subheadingStep2', { role: selectedRoleLabel })
      }
    >
      {/* Progress Step Indicator */}
      <div className="flex items-center justify-between mb-6 pb-4 border-b border-neutral-900/8 text-xs">
        <div className="flex items-center gap-2">
          <span
            className={`w-6 h-6 rounded-full flex items-center justify-center font-medium tabular-nums ${
              step === 1 ? 'bg-[#0F766E] text-white' : 'bg-[#F0FDF4] text-[#15803D] border border-[#16A34A]/20'
            }`}
          >
            {step === 2 ? <Check size={12} strokeWidth={2} /> : '1'}
          </span>
          <span className={step === 1 ? 'font-medium text-[#171717]' : 'text-text-muted'}>
            {t('auth:register.step1Label')}
          </span>
        </div>
        <div className="h-px flex-1 bg-neutral-900/8 mx-3" />
        <div className="flex items-center gap-2">
          <span
            className={`w-6 h-6 rounded-full flex items-center justify-center font-medium tabular-nums ${
              step === 2 ? 'bg-[#0F766E] text-white' : 'bg-[#F4F4F5] text-text-muted'
            }`}
          >
            2
          </span>
          <span className={step === 2 ? 'font-medium text-[#171717]' : 'text-text-muted'}>
            {t('auth:register.step2Label')}
          </span>
        </div>
      </div>

      {/* Inline Registration Error Banner */}
      {regError && (
        <div className="mb-5 p-3.5 rounded-lg bg-[#FEF2F2] border border-[#DC2626]/20 text-xs text-[#991B1B] flex items-start gap-2.5">
          <AlertCircle size={16} strokeWidth={1.5} className="text-[#DC2626] shrink-0 mt-0.5" />
          <div className="flex-1 leading-relaxed">{regError}</div>
        </div>
      )}

      {/* STEP 1: ROLE SELECTION CARDS */}
      {step === 1 && (
        <div className="space-y-3">
        <fieldset className="space-y-3">
          <legend className="sr-only">{t('auth:register.chooseRoleSr')}</legend>
          {roleCards.map((card) => {
            const Icon = card.icon;
            const isSelected = selectedRole === card.id;

            return (
              <label
                key={card.id}
                className={`p-4 rounded-xl border transition-[border-color,background-color] duration-150 cursor-pointer text-left flex items-start gap-3.5 relative focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#0F766E] ${
                  isSelected
                    ? 'border-[#0F766E] bg-[#F0FDFA]/50'
                    : 'border-neutral-900/10 hover:border-neutral-900/20 hover:bg-[#FAFAFA]'
                }`}
              >
                <input type="radio" name="account-role" value={card.id} checked={isSelected}
                  onChange={() => handleRoleSelect(card.id)} aria-labelledby={`role-${card.id}`}
                  aria-describedby={`role-${card.id}-description`} className="sr-only" />
                <div className="p-2 rounded-lg bg-[#F4F4F5] border border-neutral-900/8 text-[#525252] shrink-0 mt-0.5">
                  <Icon size={16} strokeWidth={1.5} className={isSelected ? 'text-[#0F766E]' : 'text-text-muted'} />
                </div>
                <div className="flex-1 min-w-0 pr-6">
                  <span id={`role-${card.id}`} className="block text-sm font-medium text-[#171717]">
                    {card.title}
                  </span>
                  <p className="text-xs font-medium text-[#0F766E] mt-0.5">{card.tagline}</p>
                  <span id={`role-${card.id}-description`} className="block text-xs text-[#525252] mt-1 leading-relaxed">{card.desc}</span>
                </div>

                <div className="absolute top-4 right-4">
                  <div
                    className={`w-4 h-4 rounded-full border flex items-center justify-center transition-colors ${
                      isSelected
                        ? 'bg-[#0F766E] border-[#0F766E] text-white'
                        : 'border-neutral-300 bg-white'
                    }`}
                  >
                    {isSelected && <Check size={10} strokeWidth={2.5} />}
                  </div>
                </div>
              </label>
            );
          })}

          </fieldset>
          <div className="pt-3">
            <Button
              type="button"
              variant="primary"
              size="lg"
              onClick={() => setStep(2)}
              className="w-full"
            >
              <span>{t('auth:register.continueAs', { role: selectedRoleLabel })}</span>
              <ArrowRight size={16} strokeWidth={1.5} />
            </Button>
          </div>

          <div className="pt-3 text-center">
            <p className="text-xs text-[#525252]">
              {t('auth:register.hasAccount')}{' '}
              <Link
                to="/login"
                className="font-medium text-[#0F766E] hover:text-[#115E59] hover:underline"
              >
                {t('auth:register.signIn')}
              </Link>
            </p>
          </div>
        </div>
      )}

      {/* STEP 2: PROFILE & ADAPTIVE ROLE FORM */}
      {step === 2 && (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <button
            type="button"
            onClick={() => setStep(1)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#525252] hover:text-[#171717] transition-colors mb-1"
          >
            <ArrowLeft size={14} strokeWidth={1.5} />
            <span>{t('auth:register.changeRole', { role: selectedRoleLabel })}</span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-[#171717] mb-1">
                {t('auth:register.nameLabel')}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-muted">
                  <User size={15} strokeWidth={1.5} />
                </div>
                <input
                  type="text"
                  {...register('name')}
                  placeholder={t('auth:register.namePlaceholder')}
                  className={`w-full h-10 pl-9 pr-3 rounded-lg border bg-white text-sm text-[#171717] placeholder:text-text-muted focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 ${
                    errors.name ? 'border-[#DC2626]' : 'border-neutral-900/12'
                  }`}
                />
              </div>
              {errors.name && <p className="text-xs text-[#DC2626] mt-1">{errors.name.message}</p>}
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#171717] mb-1">
                {t('auth:register.emailLabel')}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-muted">
                  <Mail size={15} strokeWidth={1.5} />
                </div>
                <input
                  type="email"
                  {...register('email')}
                  placeholder={t('auth:register.emailPlaceholder')}
                  className={`w-full h-10 pl-9 pr-3 rounded-lg border bg-white text-sm text-[#171717] placeholder:text-text-muted focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 ${
                    errors.email ? 'border-[#DC2626]' : 'border-neutral-900/12'
                  }`}
                />
              </div>
              {errors.email && <p className="text-xs text-[#DC2626] mt-1">{errors.email.message}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-[#171717] mb-1">
                {t('auth:register.phoneLabel')}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-muted">
                  <Phone size={15} strokeWidth={1.5} />
                </div>
                <input
                  type="tel"
                  {...register('phone')}
                  placeholder={t('auth:register.phonePlaceholder')}
                  className={`w-full h-10 pl-9 pr-3 rounded-lg border bg-white text-sm text-[#171717] placeholder:text-text-muted focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 ${
                    errors.phone ? 'border-[#DC2626]' : 'border-neutral-900/12'
                  }`}
                />
              </div>
              {errors.phone && <p className="text-xs text-[#DC2626] mt-1">{errors.phone.message}</p>}
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#171717] mb-1">
                {t('auth:register.cityLabel')}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-muted">
                  <MapPin size={15} strokeWidth={1.5} />
                </div>
                <input
                  type="text"
                  {...register('city')}
                  placeholder={t('auth:register.cityPlaceholder')}
                  className={`w-full h-10 pl-9 pr-3 rounded-lg border bg-white text-sm text-[#171717] placeholder:text-text-muted focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 ${
                    errors.city ? 'border-[#DC2626]' : 'border-neutral-900/12'
                  }`}
                />
              </div>
              {errors.city && <p className="text-xs text-[#DC2626] mt-1">{errors.city.message}</p>}
            </div>
          </div>

          {selectedRole === 'pharmacist' && (
            <div className="p-4 rounded-xl bg-[#FAFAFA] border border-neutral-900/8 space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#171717]">
                <FileBadge size={15} strokeWidth={1.5} className="text-[#0F766E]" />
                <span>{t('auth:register.pharmacistSection')}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525252] mb-1">
                    {t('auth:register.licenseNumberLabel')}
                  </label>
                  <input
                    type="text"
                    {...register('licenseNumber')}
                    placeholder={t('auth:register.licenseNumberPlaceholder')}
                    className="w-full h-9 px-3 rounded-lg border border-neutral-900/12 bg-white text-xs text-[#171717] custody-stamp"
                  />
                  {errors.licenseNumber && (
                    <p className="text-xs text-[#DC2626] mt-1">{errors.licenseNumber.message}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525252] mb-1">
                    {t('auth:register.registrationStateLabel')}
                  </label>
                  <input
                    type="text"
                    {...register('registrationState')}
                    placeholder={t('auth:register.registrationStatePlaceholder')}
                    className="w-full h-9 px-3 rounded-lg border border-neutral-900/12 bg-white text-xs text-[#171717]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#525252] mb-1">
                  {t('auth:register.pharmacyNameLabel')}
                </label>
                <input
                  type="text"
                  {...register('pharmacyName')}
                  placeholder={t('auth:register.pharmacyNamePlaceholder')}
                  className="w-full h-9 px-3 rounded-lg border border-neutral-900/12 bg-white text-xs text-[#171717]"
                />
              </div>
            </div>
          )}

          {selectedRole === 'ngo' && (
            <div className="p-4 rounded-xl bg-[#FAFAFA] border border-neutral-900/8 space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#171717]">
                <Briefcase size={15} strokeWidth={1.5} className="text-[#0F766E]" />
                <span>{t('auth:register.ngoSection')}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525252] mb-1">
                    {t('auth:register.organizationNameLabel')}
                  </label>
                  <input
                    type="text"
                    {...register('organizationName')}
                    placeholder={t('auth:register.organizationNamePlaceholder')}
                    className="w-full h-9 px-3 rounded-lg border border-neutral-900/12 bg-white text-xs text-[#171717]"
                  />
                  {errors.organizationName && (
                    <p className="text-xs text-[#DC2626] mt-1">
                      {errors.organizationName.message}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525252] mb-1">
                    {t('auth:register.designationLabel')}
                  </label>
                  <input
                    type="text"
                    {...register('designation')}
                    placeholder={t('auth:register.designationPlaceholder')}
                    className="w-full h-9 px-3 rounded-lg border border-neutral-900/12 bg-white text-xs text-[#171717]"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-[#171717] mb-1">
                {t('auth:register.passwordLabel')}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-muted">
                  <Lock size={15} strokeWidth={1.5} />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  {...register('password')}
                  placeholder={t('auth:register.passwordPlaceholder')}
                  className={`w-full h-10 pl-9 pr-9 rounded-lg border bg-white text-sm text-[#171717] placeholder:text-text-muted focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 ${
                    errors.password ? 'border-[#DC2626]' : 'border-neutral-900/12'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={t('auth:login.togglePasswordAria')}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-text-muted hover:text-[#171717]"
                >
                  {showPassword ? <EyeOff size={15} strokeWidth={1.5} /> : <Eye size={15} strokeWidth={1.5} />}
                </button>
              </div>
              {errors.password && (
                <p className="text-xs text-[#DC2626] mt-1">{errors.password.message}</p>
              )}
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#171717] mb-1">
                {t('auth:register.confirmPasswordLabel')}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-muted">
                  <Lock size={15} strokeWidth={1.5} />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  {...register('confirmPassword')}
                  placeholder={t('auth:register.confirmPasswordPlaceholder')}
                  className={`w-full h-10 pl-9 pr-3 rounded-lg border bg-white text-sm text-[#171717] placeholder:text-text-muted focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 ${
                    errors.confirmPassword ? 'border-[#DC2626]' : 'border-neutral-900/12'
                  }`}
                />
              </div>
              {errors.confirmPassword && (
                <p className="text-xs text-[#DC2626] mt-1">
                  {errors.confirmPassword.message}
                </p>
              )}
            </div>
          </div>

          {watchedPassword && (
            <div className="p-2.5 rounded-lg bg-[#FAFAFA] border border-neutral-900/8 space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-text-muted">{t('auth:register.strengthLabel')}</span>
                <span className="font-medium text-[#171717]">{strength.label}</span>
              </div>
              <div className="h-1 w-full bg-neutral-200 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${strength.color}`}
                  style={{ width: `${strength.percent}%` }}
                />
              </div>
              <div className="grid grid-cols-3 gap-1 text-xs text-text-muted pt-0.5">
                <span className={watchedPassword.length >= 8 ? 'text-success' : ''}>
                  {t('auth:register.ruleChars')}
                </span>
                <span className={/[A-Z]/.test(watchedPassword) ? 'text-success' : ''}>
                  {t('auth:register.ruleUpper')}
                </span>
                <span className={/[0-9]/.test(watchedPassword) ? 'text-success' : ''}>
                  {t('auth:register.ruleNumber')}
                </span>
              </div>
            </div>
          )}

          <div className="pt-1">
            <label className="inline-flex items-start gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                {...register('terms')}
                className="w-4 h-4 rounded text-[#0F766E] border-neutral-300 focus:ring-[#0F766E]/30 mt-0.5"
              />
              <span className="text-xs text-[#525252] leading-snug">
                {t('auth:register.termsLabel')}
              </span>
            </label>
            {errors.terms && (
              <p className="text-xs text-[#DC2626] mt-1">{errors.terms.message}</p>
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
              <span>{t('auth:register.submit', { role: selectedRoleLabel })}</span>
              <ArrowRight size={16} strokeWidth={1.5} />
            </Button>
          </div>
        </form>
      )}
    </AuthLayout>
  );
}
