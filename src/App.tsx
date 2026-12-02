import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Building2,
  CalendarCheck,
  CalendarOff,
  CreditCard,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { AccessControlView } from './components/AccessControlView';
import { AttendanceView } from './components/AttendanceView';
import { AuthScreen } from './components/AuthScreen';
import { DashboardView } from './components/DashboardView';
import { DepartmentsView } from './components/DepartmentsView';
import { EmployeesView } from './components/EmployeesView';
import { LeavesView } from './components/LeavesView';
import { PayrollView } from './components/PayrollView';
import { ReportsView } from './components/ReportsView';
import { Avatar } from './components/ui/Avatar';
import { ToastProvider, useToast } from './components/ui/Toast';
import { apiRequest, setAuthToken } from './lib/api';
import type { AuthUser, UserRole } from './types';

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const ROLE_DISPLAY: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  hr_admin: 'HR Admin',
  employee: 'Employee',
};

function EmsWorkspace() {
  const { showToast } = useToast();
  const [bootLoading, setBootLoading] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [changePwOpen, setChangePwOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwSaving, setPwSaving] = useState(false);

  useEffect(() => {
    apiRequest<{ needsBootstrap: boolean }>('/auth/status')
      .then((res) => {
        setNeedsBootstrap(res.needsBootstrap);
      })
      .catch(() => {
        showToast('Connection error', 'error', 'Could not reach the Meridian EMS server.');
      })
      .finally(() => {
        setBootLoading(false);
      });
  }, [showToast]);

  const navItems: NavItem[] = useMemo(() => {
    const isAdmin = user?.role === 'super_admin' || user?.role === 'hr_admin';
    return [
      {
        id: 'dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        roles: ['super_admin', 'hr_admin', 'employee'],
      },
      {
        id: 'employees',
        label: isAdmin ? 'Employees' : 'Profile & Directory',
        icon: Users,
        roles: ['super_admin', 'hr_admin', 'employee'],
      },
      {
        id: 'departments',
        label: 'Departments',
        icon: Building2,
        roles: ['super_admin', 'hr_admin'],
      },
      {
        id: 'attendance',
        label: 'Attendance',
        icon: CalendarCheck,
        roles: ['super_admin', 'hr_admin', 'employee'],
      },
      {
        id: 'leaves',
        label: 'Leave Management',
        icon: CalendarOff,
        roles: ['super_admin', 'hr_admin', 'employee'],
      },
      {
        id: 'payroll',
        label: isAdmin ? 'Payroll' : 'Salary & Payslips',
        icon: CreditCard,
        roles: ['super_admin', 'hr_admin', 'employee'],
      },
      {
        id: 'reports',
        label: 'Reports',
        icon: BarChart3,
        roles: ['super_admin', 'hr_admin'],
      },
      {
        id: 'access',
        label: 'Access & Roles',
        icon: Shield,
        roles: ['super_admin'],
      },
    ];
  }, [user?.role]);

  const allowedNavItems = useMemo(() => {
    if (!user) return [];
    return navItems.filter((item) => item.roles.includes(user.role));
  }, [navItems, user]);

  useEffect(() => {
    if (user && !allowedNavItems.some((item) => item.id === activeTab)) {
      setActiveTab('dashboard');
    }
  }, [activeTab, allowedNavItems, user]);

  function handleSignOut() {
    setAuthToken(null);
    setUser(null);
    setNeedsBootstrap(false);
    setActiveTab('dashboard');
    showToast('Signed out', 'info');
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (pwForm.newPassword.length < 8) {
      showToast('Validation error', 'error', 'New password must be at least 8 characters.');
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      showToast('Validation error', 'error', 'New passwords do not match.');
      return;
    }
    setPwSaving(true);
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: pwForm.currentPassword,
          newPassword: pwForm.newPassword,
        }),
      });
      showToast('Password updated', 'success');
      setChangePwOpen(false);
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      showToast('Password update failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setPwSaving(false);
    }
  }

  if (bootLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          <p className="text-sm font-medium text-slate-600">Connecting to Meridian EMS...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        needsBootstrap={needsBootstrap}
        onAuthenticated={(authedUser) => {
          setNeedsBootstrap(false);
          setUser(authedUser);
          setActiveTab('dashboard');
        }}
      />
    );
  }

  const activeNav = allowedNavItems.find((n) => n.id === activeTab) || allowedNavItems[0];

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white border-r border-slate-200">
      <div>
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Building2 className="h-4 w-4" />
          </div>
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Meridian EMS
          </span>
        </div>

        <nav aria-label="Primary navigation" className="p-3 space-y-1">
          {allowedNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 p-4 space-y-3">
        <div className="flex items-center gap-3">
          <Avatar src={user.avatarUrl} name={user.name} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
            <p className="truncate text-xs text-slate-500">{ROLE_DISPLAY[user.role]}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setChangePwOpen(true)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Password
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-red-50 hover:text-red-700 hover:border-red-200 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-[260px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-[260px] max-w-[80vw] h-full">
            {SidebarContent}
          </div>
        </div>
      ) : null}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline font-medium text-slate-500 whitespace-nowrap">
                Meridian EMS
              </span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="font-display font-semibold text-slate-900 truncate">
                {activeNav?.label || 'Dashboard'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap">
              {ROLE_DISPLAY[user.role]} · {user.email}
            </span>
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Sign Out
            </button>
          </div>
        </header>

        {/* Active Page Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' ? <DashboardView user={user} onNavigate={setActiveTab} /> : null}
          {activeTab === 'employees' ? <EmployeesView user={user} /> : null}
          {activeTab === 'departments' ? <DepartmentsView user={user} /> : null}
          {activeTab === 'attendance' ? <AttendanceView user={user} /> : null}
          {activeTab === 'leaves' ? <LeavesView user={user} /> : null}
          {activeTab === 'payroll' ? <PayrollView user={user} /> : null}
          {activeTab === 'reports' ? <ReportsView /> : null}
          {activeTab === 'access' && user.role === 'super_admin' ? (
            <AccessControlView currentUser={user} />
          ) : null}
        </main>
      </div>

      {/* Change Password Modal */}
      {changePwOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-base font-bold text-slate-900">Change Password</h2>
              <button
                type="button"
                onClick={() => setChangePwOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleChangePassword} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  value={pwForm.currentPassword}
                  onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">New Password (8+ chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Confirm New Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={pwForm.confirmPassword}
                  onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setChangePwOpen(false)}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pwSaving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  {pwSaving ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <EmsWorkspace />
    </ToastProvider>
  );
}
