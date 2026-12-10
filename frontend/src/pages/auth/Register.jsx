import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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

const passwordPolicy = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/[A-Z]/, 'Must contain at least 1 letter')
  .regex(/[a-z]/, 'Must contain at least 1 lowercase letter')
  .regex(/[0-9]/, 'Must contain at least 1 number');

const phoneRegex = /^[6-9]\d{9}$/;

const registerSchema = z
  .object({
    role: z.enum(['donor', 'pharmacist', 'ngo']),
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
    email: z.string().trim().email('Please provide a valid email address'),
    phone: z.string().trim().regex(phoneRegex, 'Enter a valid 10-digit Indian mobile number'),
    city: z.string().trim().min(2, 'City is required'),
    password: passwordPolicy,
    confirmPassword: z.string().min(1, 'Please confirm your password'),

    // Pharmacist fields
    licenseNumber: z.string().trim().optional(),
    pharmacyName: z.string().trim().optional(),
    registrationState: z.string().trim().optional(),
    experienceYears: z.coerce.number().min(0).optional(),

    // NGO fields
    organizationName: z.string().trim().optional(),
    designation: z.string().trim().optional(),

    terms: z.boolean().refine((val) => val === true, {
      message: 'You must accept the terms and safety policy to register',
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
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
      message: 'License number, pharmacy name, and registration state are required',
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
      message: 'Organization name and designation are required for NGOs',
      path: ['organizationName'],
    }
  );

export default function Register() {
  usePageMeta({ title: 'Create Account', noIndex: true });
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

  // Password strength meter calculation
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

  const roleCards = [
    {
      id: 'donor',
      title: 'Medicine donor',
      tagline: 'Donate unused, sealed medicines from home',
      desc: 'Submit unopened blister strips or bottles and track redistribution.',
      icon: Heart,
    },
    {
      id: 'pharmacist',
      title: 'Licensed pharmacist',
      tagline: 'Inspect and verify donated medicine packs',
      desc: 'Review batch numbers, seal integrity, and expiry dates before approval.',
      icon: ShieldCheck,
    },
    {
      id: 'ngo',
      title: 'NGO or charitable clinic',
      tagline: 'Receive verified stock for patients',
      desc: 'Request and claim pharmacist-cleared medicines matched nearby.',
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
      const user = await authRegister(values);
      toast.success('Registration completed');
      const targetPath = getDashboardPathForUser(user);
      navigate(targetPath, { replace: true });
    } catch (err) {
      const msg =
        err.response?.data?.message || err.message || 'Registration failed. Please check your inputs.';
      setRegError(msg);
    }
  };

  return (
    <AuthLayout
      artwork="network"
      heading={step === 1 ? 'Create an account' : 'Account details'}
      subheading={
        step === 1
          ? 'Choose your role in the MediBridge exchange'
          : `Completing registration for your ${selectedRole} account`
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
            Select role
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
            Account details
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
          <legend className="sr-only">Choose your role</legend>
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
              <span>Continue as {selectedRole}</span>
              <ArrowRight size={16} strokeWidth={1.5} />
            </Button>
          </div>

          <div className="pt-3 text-center">
            <p className="text-xs text-[#525252]">
              Already have an account?{' '}
              <Link
                to="/login"
                className="font-medium text-[#0F766E] hover:text-[#115E59] hover:underline"
              >
                Sign in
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
            <span>Change role ({selectedRole})</span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-[#171717] mb-1">
                Full name
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-muted">
                  <User size={15} strokeWidth={1.5} />
                </div>
                <input
                  type="text"
                  {...register('name')}
                  placeholder="Dr. Sunita Rao"
                  className={`w-full h-10 pl-9 pr-3 rounded-lg border bg-white text-sm text-[#171717] placeholder:text-text-muted focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 ${
                    errors.name ? 'border-[#DC2626]' : 'border-neutral-900/12'
                  }`}
                />
              </div>
              {errors.name && <p className="text-xs text-[#DC2626] mt-1">{errors.name.message}</p>}
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#171717] mb-1">
                Email address
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-muted">
                  <Mail size={15} strokeWidth={1.5} />
                </div>
                <input
                  type="email"
                  {...register('email')}
                  placeholder="user@example.com"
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
                Mobile number
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-muted">
                  <Phone size={15} strokeWidth={1.5} />
                </div>
                <input
                  type="tel"
                  {...register('phone')}
                  placeholder="9876543210"
                  className={`w-full h-10 pl-9 pr-3 rounded-lg border bg-white text-sm text-[#171717] placeholder:text-text-muted focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 ${
                    errors.phone ? 'border-[#DC2626]' : 'border-neutral-900/12'
                  }`}
                />
              </div>
              {errors.phone && <p className="text-xs text-[#DC2626] mt-1">{errors.phone.message}</p>}
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#171717] mb-1">
                City
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-muted">
                  <MapPin size={15} strokeWidth={1.5} />
                </div>
                <input
                  type="text"
                  {...register('city')}
                  placeholder="Pune"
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
                <span>Pharmacist licensing credentials</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525252] mb-1">
                    Pharmacy license number *
                  </label>
                  <input
                    type="text"
                    {...register('licenseNumber')}
                    placeholder="MH-PHARM-2024-XXXX"
                    className="w-full h-9 px-3 rounded-lg border border-neutral-900/12 bg-white text-xs text-[#171717] custody-stamp"
                  />
                  {errors.licenseNumber && (
                    <p className="text-xs text-[#DC2626] mt-1">{errors.licenseNumber.message}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525252] mb-1">
                    State council *
                  </label>
                  <input
                    type="text"
                    {...register('registrationState')}
                    placeholder="Maharashtra"
                    className="w-full h-9 px-3 rounded-lg border border-neutral-900/12 bg-white text-xs text-[#171717]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#525252] mb-1">
                  Affiliated pharmacy or hospital *
                </label>
                <input
                  type="text"
                  {...register('pharmacyName')}
                  placeholder="Apex Community Chemist"
                  className="w-full h-9 px-3 rounded-lg border border-neutral-900/12 bg-white text-xs text-[#171717]"
                />
              </div>
            </div>
          )}

          {selectedRole === 'ngo' && (
            <div className="p-4 rounded-xl bg-[#FAFAFA] border border-neutral-900/8 space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#171717]">
                <Briefcase size={15} strokeWidth={1.5} className="text-[#0F766E]" />
                <span>Organization representation</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525252] mb-1">
                    Organization or clinic name *
                  </label>
                  <input
                    type="text"
                    {...register('organizationName')}
                    placeholder="Seva Health Trust"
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
                    Designation *
                  </label>
                  <input
                    type="text"
                    {...register('designation')}
                    placeholder="Medical Coordinator"
                    className="w-full h-9 px-3 rounded-lg border border-neutral-900/12 bg-white text-xs text-[#171717]"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-[#171717] mb-1">
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-muted">
                  <Lock size={15} strokeWidth={1.5} />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  {...register('password')}
                  placeholder="Minimum 8 characters"
                  className={`w-full h-10 pl-9 pr-9 rounded-lg border bg-white text-sm text-[#171717] placeholder:text-text-muted focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 ${
                    errors.password ? 'border-[#DC2626]' : 'border-neutral-900/12'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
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
                Confirm password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-muted">
                  <Lock size={15} strokeWidth={1.5} />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  {...register('confirmPassword')}
                  placeholder="Re-enter password"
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
                <span className="text-text-muted">Strength</span>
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
                  8+ chars
                </span>
                <span className={/[A-Z]/.test(watchedPassword) ? 'text-success' : ''}>
                  1 uppercase
                </span>
                <span className={/[0-9]/.test(watchedPassword) ? 'text-success' : ''}>
                  1 number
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
                I certify that registered medicines donated or verified are sealed and unexpired.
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
              <span>Create {selectedRole} account</span>
              <ArrowRight size={16} strokeWidth={1.5} />
            </Button>
          </div>
        </form>
      )}
    </AuthLayout>
  );
}
