import React, { useState } from 'react';
import {
  ShieldCheck,
  Lock,
  User,
  Mail,
  Phone,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Alert } from '../../components/ui/Alert';
import { bootstrapFirstOwnerApi, ApiError } from '../../services/api';

interface FirstOwnerSetupPageProps {
  onNavigate: (view: string) => void;
}

export const FirstOwnerSetupPage: React.FC<FirstOwnerSetupPageProps> = ({ onNavigate }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [setupSecret, setSetupSecret] = useState('');
  const [branch, setBranch] = useState('Sultanpur Central');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      await bootstrapFirstOwnerApi({
        name,
        email,
        phone,
        password,
        setupSecret,
        branch,
      });
      setSuccess(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Setup failed. Verify your setup secret and details.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50 dark:bg-slate-950">
      <div className="w-full max-w-lg space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex w-12 h-12 rounded-xl bg-brand-500/10 text-brand-600 dark:text-brand-400 items-center justify-center text-2xl mb-1">
            🛺
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            First Owner Initialization
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            One-time dealership owner setup for Sultanpur branch
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
          {error && <Alert variant="error">{error}</Alert>}

          {success ? (
            <div className="space-y-4 text-center">
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
                <h3 className="font-semibold text-sm">Dealership Owner Initialized!</h3>
                <p className="text-xs mt-1">
                  The primary administrator account has been created. First owner initialization is
                  now permanently closed.
                </p>
              </div>

              <Button
                variant="primary"
                className="w-full"
                onClick={() => onNavigate('login')}
                rightIcon={<ArrowRight className="w-4 h-4" />}
              >
                Sign In With Owner Credentials
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <Alert variant="warning" title="One-Time Setup Notice">
                This endpoint establishes the dealership Owner (ADMIN). Once an administrator
                account is created, this initialization process is sealed permanently.
              </Alert>

              <Input
                label="Owner Full Name"
                placeholder="e.g. Ramesh Kumar Verma"
                value={name}
                onChange={(e) => setName(e.target.value)}
                leftIcon={<User className="w-4 h-4 text-slate-400" />}
                required
              />

              <Input
                label="Owner Email Address"
                type="email"
                placeholder="owner@autodesk-sultanpur.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                leftIcon={<Mail className="w-4 h-4 text-slate-400" />}
                required
              />

              <Input
                label="Owner Mobile Phone"
                placeholder="9876543210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                leftIcon={<Phone className="w-4 h-4 text-slate-400" />}
                helperText="10-digit Indian mobile number"
                required
              />

              <Input
                label="Master Password"
                type="password"
                placeholder="At least 8 chars with mixed case, digit & symbol"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                leftIcon={<Lock className="w-4 h-4 text-slate-400" />}
                required
              />

              <Input
                label="One-Time Setup Secret"
                type="password"
                placeholder="Configured OWNER_BOOTSTRAP_SECRET"
                value={setupSecret}
                onChange={(e) => setSetupSecret(e.target.value)}
                leftIcon={<ShieldCheck className="w-4 h-4 text-slate-400" />}
                helperText="Matches the OWNER_BOOTSTRAP_SECRET configured on the backend"
                required
              />

              <Input
                label="Branch Designation"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                required
              />

              <Button type="submit" variant="primary" className="w-full" isLoading={isLoading}>
                Initialize First Owner
              </Button>

              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 inline-flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Return to login</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
