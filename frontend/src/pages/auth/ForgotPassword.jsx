import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Mail, ArrowRight, ArrowLeft, CheckCircle2 } from 'lucide-react';
import AuthLayout from '../../layouts/AuthLayout';
import Button from '../../components/ui/Button';
import { forgotPassword } from '../../api/auth.api';

const forgotSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .email('Please provide a valid email address'),
});

export default function ForgotPassword() {
  const [isSent, setIsSent] = useState(false);
  const [countdown, setCountdown] = useState(0);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(forgotSchema),
    defaultValues: { email: '' },
  });

  const submittedEmail = watch('email');

  useEffect(() => {
    let timer;
    if (countdown > 0) {
      timer = setTimeout(() => setCountdown(countdown - 1), 1000);
    }
    return () => clearTimeout(timer);
  }, [countdown]);

  const onSubmit = async (values) => {
    try {
      await forgotPassword(values);
    } catch {
      // Intentionally silent: security rule requires always returning generic success
    } finally {
      setIsSent(true);
      setCountdown(30);
    }
  };

  return (
    <AuthLayout
      heading="Reset your password"
      subheading="Enter the email associated with your MediBridge account"
    >
      {!isSent ? (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium text-[#171717] mb-1.5">
              Registered email address
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-text-muted">
                <Mail size={16} strokeWidth={1.5} />
              </div>
              <input
                type="email"
                {...register('email')}
                placeholder="you@organization.org"
                className={`w-full h-10 pl-9 pr-3 rounded-lg border bg-white text-sm text-[#171717] placeholder:text-text-muted focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 ${
                  errors.email ? 'border-[#DC2626]' : 'border-neutral-900/12 hover:border-neutral-900/25'
                }`}
              />
            </div>
            {errors.email && (
              <p className="mt-1 text-xs text-[#DC2626]">{errors.email.message}</p>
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
              <span>Send recovery link</span>
              <ArrowRight size={16} strokeWidth={1.5} />
            </Button>
          </div>

          <div className="pt-4 text-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E] hover:text-[#115E59] hover:underline"
            >
              <ArrowLeft size={14} strokeWidth={1.5} />
              <span>Back to sign in</span>
            </Link>
          </div>
        </form>
      ) : (
        <div className="text-center py-4 space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#F0FDF4] text-success border border-[#16A34A]/20 flex items-center justify-center mx-auto">
            <CheckCircle2 size={22} strokeWidth={1.5} />
          </div>

          <div>
            <h4 className="text-base font-medium text-[#171717]">
              Check your inbox
            </h4>
            <p className="text-xs text-[#525252] mt-1.5 leading-relaxed max-w-sm mx-auto">
              If an account exists with <strong className="font-medium text-[#171717]">{submittedEmail}</strong>, a password reset link has been sent.
            </p>
          </div>

          <div className="p-3 rounded-lg bg-[#FAFAFA] border border-neutral-900/8 text-xs text-text-muted">
            The link expires in <strong className="font-medium text-[#171717]">15 minutes</strong>.
          </div>

          <div className="pt-2 flex flex-col gap-2">
            <Button
              variant="outline"
              size="md"
              disabled={countdown > 0 || isSubmitting}
              onClick={handleSubmit(onSubmit)}
              className="w-full"
            >
              {countdown > 0 ? `Resend email in ${countdown}s` : 'Resend recovery email'}
            </Button>

            <Link to="/login">
              <Button variant="ghost" size="sm" className="w-full">
                Back to sign in
              </Button>
            </Link>
          </div>
        </div>
      )}
    </AuthLayout>
  );
}

