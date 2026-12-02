import React, { useState } from 'react';
import { Building2, Eye, EyeOff, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api';
import type { AuthUser } from '../types';
import { useToast } from './ui/Toast';

interface AuthScreenProps {
  needsBootstrap: boolean;
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthScreen({ needsBootstrap, onAuthenticated }: AuthScreenProps) {
  const { showToast } = useToast();
  const [name, setName] = useState('Priya Nair');
  const [email, setEmail] = useState(needsBootstrap ? 'admin@meridian-ems.com' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [initializeSampleData, setInitializeSampleData] = useState(true);
  const [createRoleAccounts, setCreateRoleAccounts] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (needsBootstrap) {
      if (!name.trim() || !email.trim()) {
        setError('Please enter your full name and work email.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }

      setSubmitting(true);
      try {
        const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/bootstrap', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim(),
            password,
            initializeSampleData,
            createRoleAccounts: initializeSampleData && createRoleAccounts,
          }),
        });
        setAuthToken(res.token);
        showToast('Workspace initialized', 'success', `Signed in as ${res.user.name}`);
        onAuthenticated(res.user);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to initialize workspace');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      setAuthToken(res.token);
      showToast('Welcome back', 'success', `Signed in as ${res.user.name}`);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Enterprise Overview Column */}
      <div className="lg:w-[44%] bg-slate-900 text-white p-8 sm:p-12 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Building2 className="h-5 w-5" />
            </div>
            <span className="font-display text-xl font-bold tracking-tight">Meridian EMS</span>
          </div>

          <div className="mt-14 max-w-md">
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white [text-wrap:balance]">
              Workforce operations, unified in one system.
            </h1>
            <p className="mt-4 text-sm sm:text-base leading-relaxed text-slate-300">
              Manage employee records, department structure, daily attendance, leave approvals, monthly payroll, and audit-ready PDF &amp; Excel reporting with strict role-based access control.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 border-t border-slate-800 pt-8 sm:grid-cols-3 lg:grid-cols-1">
            <div>
              <p className="text-sm font-semibold text-white">Super Admin</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Full platform control across employee lifecycle, payroll runs, reports, and portal role permissions.
              </p>
            </div>
            <div>
              <p className="text-sm font-semibold text-white">HR Admin</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Manage employee directory, department assignments, daily attendance, leave reviews, and monthly payslips.
              </p>
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Employee Self-Service</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Daily check-in and check-out, leave applications, balance tracking, and downloadable salary slips.
              </p>
            </div>
          </div>
        </div>

        <p className="mt-10 text-xs text-slate-400">
          Meridian Enterprise Workforce Platform · Role-Based Access Control
        </p>
      </div>

      {/* Right Authentication / First-Run Setup Form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-7 sm:p-9 shadow-sm">
          <div className="flex items-center gap-2.5 text-blue-600">
            <ShieldCheck className="h-5 w-5" />
            <span className="text-xs font-semibold tracking-wide uppercase">
              {needsBootstrap ? 'Initial Workspace Setup' : 'Secure Portal Sign In'}
            </span>
          </div>

          <h2 className="mt-2 font-display text-2xl font-bold text-slate-900">
            {needsBootstrap ? 'Claim Super Admin Access' : 'Sign in to your account'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            {needsBootstrap
              ? 'Create the primary Super Admin credentials to initialize your MongoDB workforce database.'
              : 'Enter your work email and password to access your Meridian EMS workspace.'}
          </p>

          {error ? (
            <div
              role="alert"
              className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {needsBootstrap ? (
              <div>
                <label htmlFor="setup-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Super Admin Full Name
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="setup-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Priya Nair"
                    className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  />
                </div>
              </div>
            ) : null}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Work Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                {needsBootstrap ? 'Create Password (min. 8 characters)' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={needsBootstrap ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {needsBootstrap ? (
              <>
                <div>
                  <label htmlFor="setup-confirm" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="setup-confirm"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    />
                  </div>
                </div>

                <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={initializeSampleData}
                      onChange={(e) => setInitializeSampleData(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    <span className="text-xs leading-relaxed text-slate-700">
                      <span className="font-medium text-slate-900">Initialize organization records</span>
                      <span className="block text-slate-500">
                        Populate MongoDB with 5 departments, 8 employee profiles, attendance history, leave requests, and payroll cycles.
                      </span>
                    </span>
                  </label>

                  {initializeSampleData ? (
                    <label className="flex items-start gap-2.5 cursor-pointer border-t border-slate-200 pt-2.5">
                      <input
                        type="checkbox"
                        checked={createRoleAccounts}
                        onChange={(e) => setCreateRoleAccounts(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                      />
                      <span className="text-xs leading-relaxed text-slate-700">
                        <span className="font-medium text-slate-900">Provision HR Admin &amp; Employee logins</span>
                        <span className="block text-slate-500">
                          Creates <span className="font-mono">hr@meridian-ems.com</span> (HR Admin) and{' '}
                          <span className="font-mono">mei.lin@meridian-ems.com</span> (Employee) using your chosen password.
                        </span>
                      </span>
                    </label>
                  ) : null}
                </div>
              </>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50 transition-colors"
            >
              {submitting
                ? needsBootstrap
                  ? 'Initializing Workspace...'
                  : 'Signing In...'
                : needsBootstrap
                  ? 'Initialize Workspace & Sign In'
                  : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
