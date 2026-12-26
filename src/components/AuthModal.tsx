import React, { useEffect, useState } from 'react';
import {
  X,
  Lock,
  Mail,
  User as UserIcon,
  Phone,
  MapPin,
  ShieldCheck,
  Building2,
  Truck,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api';
import { AuthUser, PublicCentre, RegionStat } from '../types';
import { BrandLogo } from './BrandLogo';

interface AuthModalProps {
  initialEmail?: string;
  initialRole?: 'super_admin' | 'head' | 'user' | 'driver';
  regions: RegionStat[];
  centres: PublicCentre[];
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

type LoginPortalRole = 'super_admin' | 'head' | 'user' | 'driver';

const ROLE_OPTIONS: Array<{
  id: LoginPortalRole;
  title: string;
  subtitle: string;
  icon: typeof ShieldCheck;
  demoEmail: string;
  demoPass: string;
  demoName: string;
}> = [
  {
    id: 'super_admin',
    title: 'Super Admin Login',
    subtitle: 'Full access to all regions, centres, users, fleet & live monitoring',
    icon: ShieldCheck,
    demoEmail: 'creator@plastiq.ai',
    demoPass: 'Creator@2026',
    demoName: 'Naveen J (Super Admin)',
  },
  {
    id: 'head',
    title: 'Collection Centre Head Login',
    subtitle: 'Select your assigned DWCC area before signing in',
    icon: Building2,
    demoEmail: 'head.hennur@plastiq.ai',
    demoPass: 'Head@2026',
    demoName: 'DWCC Manager',
  },
  {
    id: 'user',
    title: 'Public User Login',
    subtitle: 'Report dry waste, track routes, view assigned driver details',
    icon: UserIcon,
    demoEmail: 'citizen@plastiq.ai',
    demoPass: 'Citizen@2026',
    demoName: 'Rohan Kulkarni',
  },
  {
    id: 'driver',
    title: 'Driver / Cleaner Login',
    subtitle: 'Restricted view for assigned pickup tasks & proof upload',
    icon: Truck,
    demoEmail: 'driver.ravi@plastiq.ai',
    demoPass: 'Driver@2026',
    demoName: 'Ravi Kumar',
  },
];

const HEAD_DEMO_EMAILS: Record<string, string> = {
  'dwcc-hennur': 'head.hennur@plastiq.ai',
  'dwcc-krpuram': 'head.krpuram@plastiq.ai',
  'dwcc-hebbal': 'head.hebbal@plastiq.ai',
  'dwcc-yelahanka': 'head.yelahanka@plastiq.ai',
};

function inferRoleFromEmail(email?: string): LoginPortalRole | null {
  if (!email) return null;
  const e = email.toLowerCase();
  if (e.includes('creator@')) return 'super_admin';
  if (e.includes('head.')) return 'head';
  if (e.includes('driver.')) return 'driver';
  if (e.includes('citizen@')) return 'user';
  return null;
}

export function AuthModal({
  initialEmail,
  initialRole,
  regions,
  centres,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const inferredRole = initialRole || inferRoleFromEmail(initialEmail);
  const [selectedRole, setSelectedRole] = useState<LoginPortalRole>(inferredRole || 'super_admin');
  const [step, setStep] = useState<'role' | 'centre' | 'credentials'>(
    inferredRole === 'head' && !initialEmail ? 'centre' : inferredRole || initialEmail ? 'credentials' : 'role'
  );
  const [selectedCentreId, setSelectedCentreId] = useState<string>(() => {
    if (initialEmail?.includes('krpuram')) return 'dwcc-krpuram';
    if (initialEmail?.includes('hebbal')) return 'dwcc-hebbal';
    if (initialEmail?.includes('yelahanka')) return 'dwcc-yelahanka';
    return centres[0]?.id || 'dwcc-hennur';
  });

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState(() => {
    if (initialEmail) return initialEmail;
    return ROLE_OPTIONS.find((r) => r.id === (inferredRole || 'super_admin'))?.demoEmail || '';
  });
  const [password, setPassword] = useState(() => {
    const r = inferredRole || 'super_admin';
    return ROLE_OPTIONS.find((o) => o.id === r)?.demoPass || '';
  });
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [regionId, setRegionId] = useState(regions[0]?.id || 'reg-hennur');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (centres.length > 0 && !centres.some((c) => c.id === selectedCentreId)) {
      setSelectedCentreId(centres[0].id);
    }
  }, [centres, selectedCentreId]);

  const activeCentre = centres.find((c) => c.id === selectedCentreId) || null;
  const activeRoleMeta = ROLE_OPTIONS.find((r) => r.id === selectedRole) || ROLE_OPTIONS[0];

  const handleChooseRole = (role: LoginPortalRole) => {
    setSelectedRole(role);
    setMode('login');
    setError(null);
    if (role === 'head') {
      setStep('centre');
      return;
    }
    const meta = ROLE_OPTIONS.find((r) => r.id === role)!;
    setEmail(meta.demoEmail);
    setPassword(meta.demoPass);
    setStep('credentials');
  };

  const handleChooseCentre = (centre: PublicCentre) => {
    setSelectedCentreId(centre.id);
    setError(null);
    const demoEmail = HEAD_DEMO_EMAILS[centre.id];
    if (demoEmail) {
      setEmail(demoEmail);
      setPassword('Head@2026');
    } else {
      setEmail('');
      setPassword('');
    }
    setStep('credentials');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        mode === 'login'
          ? {
              email,
              password,
              expected_role: selectedRole,
              ...(selectedRole === 'head' ? { centre_id: selectedCentreId } : {}),
            }
          : { name, email, password, phone, region_id: regionId };
      const res = await apiRequest<{ token: string; user: AuthUser }>(endpoint, {
        method: 'POST',
        body,
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err?.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-[#DDE7E1] rounded-2xl w-full max-w-4xl overflow-hidden grid grid-cols-1 md:grid-cols-12 shadow-xl my-auto">
        {/* Left column: Role Login Selector */}
        <div className="md:col-span-5 bg-[#0B261C] text-white p-6 flex flex-col justify-between gap-6">
          <div>
            <BrandLogo variant="light" size="sm" />
            <h2 className="font-display text-xl font-bold mt-5 mb-2">Role-Based Login Portal</h2>
            <p className="text-xs text-[#B6CFC3] leading-relaxed">
              Choose your login type below. Collection Centre Heads must select their assigned DWCC and are verified on the backend.
            </p>

            <div className="mt-5 space-y-2">
              {ROLE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const isSelected = selectedRole === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleChooseRole(opt.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer flex items-start gap-2.5 ${
                      isSelected
                        ? 'bg-emerald-600/25 border-emerald-400 text-white'
                        : 'bg-white/5 border-white/10 text-[#D4E6DD] hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold">{opt.title}</p>
                      <p className="text-[11px] text-[#9BB7A9] leading-snug">{opt.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="text-[11px] text-[#8FAEA0] border-t border-white/10 pt-3 space-y-1">
            <p className="text-emerald-300 font-medium">Demo Super Admin: Naveen J (Super Admin)</p>
            <p>Passwords are verified server-side via scrypt hashes and SQLite session tokens.</p>
          </div>
        </div>

        {/* Right column: Centre Selection (Head only) or Login / Register Form */}
        <div className="md:col-span-7 p-6 sm:p-8 relative flex flex-col justify-center">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="absolute top-4 right-4 p-2 rounded-lg text-[#54685E] hover:bg-[#EDF3EF] hover:text-[#0B261C] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          {/* STEP: SELECT COLLECTION CENTRE (HEAD LOGIN) */}
          {selectedRole === 'head' && step === 'centre' && (
            <div className="space-y-5">
              <div>
                <p className="text-xs font-mono text-emerald-700 mb-1">Step 1 of 2 · Collection Centre Head Login</p>
                <h3 className="font-display text-2xl font-bold text-[#0B261C]">
                  Select Your Assigned Collection Centre
                </h3>
                <p className="text-xs text-[#54685E] mt-1">
                  Your login credentials will be checked on the backend against the selected DWCC. Heads cannot access unassigned centres.
                </p>
              </div>

              <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
                {centres.map((centre) => {
                  const chosen = centre.id === selectedCentreId;
                  return (
                    <button
                      key={centre.id}
                      type="button"
                      onClick={() => handleChooseCentre(centre)}
                      className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                        chosen
                          ? 'bg-emerald-50 border-emerald-500'
                          : 'bg-[#F6F9F7] border-[#DDE7E1] hover:border-[#0B261C]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#0B261C]">{centre.name}</p>
                        <p className="text-xs text-[#54685E] mt-0.5">{centre.address}</p>
                        <p className="text-[11px] font-mono text-emerald-800 mt-1">
                          Region: {centre.region_name || centre.region_id}
                        </p>
                      </div>
                      <CheckCircle2
                        className={`w-5 h-5 shrink-0 mt-0.5 ${chosen ? 'text-emerald-700' : 'text-[#CBD8D1]'}`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP: CREDENTIALS / PUBLIC REGISTRATION */}
          {!(selectedRole === 'head' && step === 'centre') && (
            <div>
              {selectedRole === 'head' && (
                <button
                  type="button"
                  onClick={() => {
                    setStep('centre');
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-[#0B261C] mb-4 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Change Collection Centre ({activeCentre?.name || 'Selected DWCC'})
                </button>
              )}

              {selectedRole === 'user' && (
                <div className="inline-flex items-center gap-1 p-1 bg-[#EDF3EF] rounded-lg mb-5">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                    }}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      mode === 'login' ? 'bg-white text-[#0B261C] shadow-xs' : 'text-[#4A5B52]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setEmail('');
                      setPassword('');
                      setError(null);
                    }}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      mode === 'register' ? 'bg-white text-[#0B261C] shadow-xs' : 'text-[#4A5B52]'
                    }`}
                  >
                    Public Registration
                  </button>
                </div>
              )}

              <p className="text-xs font-mono text-emerald-700 mb-1">
                {mode === 'register'
                  ? 'New Public Citizen Account'
                  : selectedRole === 'head'
                    ? `Step 2 of 2 · ${activeCentre?.name || 'DWCC Login'}`
                    : selectedRole === 'super_admin'
                      ? 'Unrestricted Platform Access · No Area Selection Required'
                      : activeRoleMeta.title}
              </p>

              <h3 className="font-display text-2xl font-bold text-[#0B261C] mb-1">
                {mode === 'register' ? 'Register as Public User' : activeRoleMeta.title}
              </h3>
              <p className="text-xs text-[#54685E] mb-5">
                {mode === 'register'
                  ? 'Register to report dry waste piles, view route maps, share GPS location, and track driver assignment.'
                  : selectedRole === 'super_admin'
                    ? 'Sign in with Super Admin credentials (demo profile: Naveen J (Super Admin)).'
                    : selectedRole === 'head'
                      ? 'Backend validates that your account is assigned to the selected collection centre.'
                      : activeRoleMeta.subtitle}
              </p>

              {error && (
                <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-[#2E3C35] mb-1">Full Name</label>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-[#64786D] absolute left-3 top-2.5" />
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="e.g., Priya Venkatesh"
                          className="w-full pl-9 pr-3 py-2 text-sm border border-[#CBD8D1] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#2E3C35] mb-1">Phone (Optional)</label>
                        <div className="relative">
                          <Phone className="w-4 h-4 text-[#64786D] absolute left-3 top-2.5" />
                          <input
                            type="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="+91 98XXX XXXXX"
                            className="w-full pl-9 pr-3 py-2 text-sm border border-[#CBD8D1] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#2E3C35] mb-1">Your Bengaluru Area</label>
                        <div className="relative">
                          <MapPin className="w-4 h-4 text-[#64786D] absolute left-3 top-2.5" />
                          <select
                            value={regionId}
                            onChange={(e) => setRegionId(e.target.value)}
                            className="w-full pl-9 pr-3 py-2 text-sm border border-[#CBD8D1] rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          >
                            {regions.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#2E3C35] mb-1">Email Address</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#64786D] absolute left-3 top-2.5" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-[#CBD8D1] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2E3C35] mb-1">Password</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#64786D] absolute left-3 top-2.5" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-[#CBD8D1] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                </div>

                {selectedRole === 'head' && mode === 'login' && (
                  <div className="p-2.5 rounded-lg bg-[#F6F9F7] border border-[#DDE7E1] text-[11px] text-[#37473F] flex items-center justify-between gap-2">
                    <span>Selected Centre:</span>
                    <strong className="text-[#0B261C] text-right">{activeCentre?.name || selectedCentreId}</strong>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-[#0B261C] hover:bg-[#11382A] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  {loading
                    ? 'Verifying...'
                    : mode === 'register'
                      ? 'Register & Open Dashboard'
                      : `Sign In as ${
                          selectedRole === 'super_admin'
                            ? 'Super Admin'
                            : selectedRole === 'head'
                              ? 'Collection Centre Head'
                              : selectedRole === 'driver'
                                ? 'Driver / Cleaner'
                                : 'Public User'
                        }`}
                </button>

                {mode === 'login' && selectedRole === 'super_admin' && (
                  <p className="text-[11px] text-center text-[#64786D]">
                    Demo account: <span className="font-mono text-[#0B261C]">creator@plastiq.ai</span> · Password:{' '}
                    <span className="font-mono text-[#0B261C]">Creator@2026</span>
                  </p>
                )}
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
