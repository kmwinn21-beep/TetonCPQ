import { AuthCard } from '@/components/auth/AuthCard';
import { ForgotForm } from '@/components/auth/ForgotForm';

export const dynamic = 'force-dynamic';

export default function ForgotPage() {
  return (
    <AuthCard title="Forgot password?" subtitle="Enter your work email and we’ll send a link to choose a new password.">
      <ForgotForm />
    </AuthCard>
  );
}
