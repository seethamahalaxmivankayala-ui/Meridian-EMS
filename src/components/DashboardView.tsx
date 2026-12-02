import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Building,
  CalendarCheck2,
  CalendarOff,
  Clock,
  Download,
  LogIn,
  LogOut,
  UserCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { exportPayslipPDF, formatCurrency, formatMonthYear } from '../lib/exportUtils';
import type { AuthUser, DashboardData } from '../types';
import { StatusBadge } from './ui/StatusBadge';
import { useToast } from './ui/Toast';

interface DashboardViewProps {
  user: AuthUser;
  onNavigate: (tab: string) => void;
}

export function DashboardView({ user, onNavigate }: DashboardViewProps) {
  const { showToast } = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [clocking, setClocking] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<DashboardData>('/dashboard');
      setData(res);
    } catch (err) {
      showToast('Failed to load dashboard', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function handleCheckIn() {
    setClocking(true);
    try {
      await apiRequest('/attendance/check-in', { method: 'POST', body: JSON.stringify({}) });
      showToast('Checked in for today', 'success');
      await loadDashboard();
    } catch (err) {
      showToast('Check-in failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setClocking(false);
    }
  }

  async function handleCheckOut() {
    setClocking(true);
    try {
      await apiRequest('/attendance/check-out', { method: 'POST', body: JSON.stringify({}) });
      showToast('Checked out successfully', 'success');
      await loadDashboard();
    } catch (err) {
      showToast('Check-out failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setClocking(false);
    }
  }

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white p-5" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white p-6" />
          <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white p-6" />
        </div>
      </div>
    );
  }

  const isAdmin = user.role === 'super_admin' || user.role === 'hr_admin';
  const personal = data.personalSummary;

  if (!isAdmin) {
    const todayRec = personal?.todayRecord;
    const latestPay = personal?.latestPayslip;
    const profile = personal?.profile;

    return (
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Welcome back, {user.name}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {profile
                ? `${profile.employeeCode} · ${profile.designation} · ${
                    typeof profile.departmentId === 'object' ? profile.departmentId.name : ''
                  }`
                : 'Employee Self-Service Portal'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {!todayRec?.checkIn ? (
              <button
                type="button"
                disabled={clocking}
                onClick={handleCheckIn}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <LogIn className="h-4 w-4" />
                Check In Today
              </button>
            ) : !todayRec?.checkOut ? (
              <button
                type="button"
                disabled={clocking}
                onClick={handleCheckOut}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <LogOut className="h-4 w-4" />
                Check Out ({todayRec.checkIn})
              </button>
            ) : (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-700 tabular-nums">
                Completed Today · {todayRec.checkIn} – {todayRec.checkOut} ({todayRec.workHours}h)
              </div>
            )}
            <button
              type="button"
              onClick={() => onNavigate('leaves')}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Apply for Leave
            </button>
          </div>
        </div>

        {/* Employee Personal KPIs */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Present Days (This Month)</p>
            <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {personal?.monthPresent ?? 0}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {personal?.monthHalfDay ?? 0} half day · {personal?.monthAbsent ?? 0} absent
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Annual Leave Balance</p>
            <p className="mt-2 font-display text-2xl font-bold text-blue-600 tabular-nums">
              {profile?.leaveBalances?.annual ?? 0} days
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              Sick: {profile?.leaveBalances?.sick ?? 0}d · Personal: {profile?.leaveBalances?.personal ?? 0}d
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Pending Leave Requests</p>
            <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {personal?.pendingLeaves ?? 0}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('leaves')}
              className="mt-1 text-xs font-medium text-blue-600 hover:underline"
            >
              View leave history
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Latest Net Salary</p>
            <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {latestPay ? formatCurrency(latestPay.netSalary) : '—'}
            </p>
            {latestPay ? (
              <button
                type="button"
                onClick={() => exportPayslipPDF(latestPay)}
                className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
              >
                <Download className="h-3 w-3" />
                Download {formatMonthYear(latestPay.month, latestPay.year)}
              </button>
            ) : (
              <p className="mt-1 text-xs text-slate-500">No payslip generated yet</p>
            )}
          </div>
        </div>

        {/* Recent Activity */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="font-display text-base font-semibold text-slate-900">Recent Workspace Activity</h2>
          <div className="mt-4 divide-y divide-slate-100">
            {data.recentActivities.slice(0, 6).map((act) => (
              <div key={act._id} className="flex items-start justify-between gap-4 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {act.action} <span className="font-normal text-slate-500">by {act.actorName}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">{act.details}</p>
                </div>
                <span className="text-xs text-slate-400 tabular-nums whitespace-nowrap">
                  {new Date(act.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const { stats } = data;
  const kpiCards = [
    {
      label: 'Total Employees',
      value: stats.totalEmployees,
      sub: `${stats.activeEmployees} active · ${stats.inactiveEmployees} inactive`,
      icon: Users,
      tone: 'bg-blue-50 text-blue-600',
    },
    {
      label: 'Active Employees',
      value: stats.activeEmployees,
      sub: `${stats.totalEmployees ? Math.round((stats.activeEmployees / stats.totalEmployees) * 100) : 0}% of workforce`,
      icon: UserCheck,
      tone: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Inactive Employees',
      value: stats.inactiveEmployees,
      sub: 'Offboarded or paused',
      icon: UserMinus,
      tone: 'bg-slate-100 text-slate-600',
    },
    {
      label: 'Total Departments',
      value: stats.totalDepartments,
      sub: 'Active operating units',
      icon: Building,
      tone: 'bg-blue-50 text-blue-600',
    },
    {
      label: 'Present Today',
      value: stats.presentToday,
      sub: `${stats.halfDayToday} half day recorded`,
      icon: CalendarCheck2,
      tone: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Absent Today',
      value: stats.absentToday,
      sub: `${stats.unmarkedToday} unmarked today`,
      icon: CalendarOff,
      tone: 'bg-red-50 text-red-600',
    },
    {
      label: 'On Leave Today',
      value: stats.onLeaveToday,
      sub: 'Approved leave schedules',
      icon: Clock,
      tone: 'bg-amber-50 text-amber-700',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header + Quick Check-In / Quick Actions */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Workforce Overview</h1>
          <p className="mt-1 text-sm text-slate-600">
            Real-time organization headcount, daily attendance, and operational activity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {personal?.profile ? (
            !personal.todayRecord?.checkIn ? (
              <button
                type="button"
                disabled={clocking}
                onClick={handleCheckIn}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <LogIn className="h-3.5 w-3.5 text-blue-600" />
                Quick Check In
              </button>
            ) : !personal.todayRecord?.checkOut ? (
              <button
                type="button"
                disabled={clocking}
                onClick={handleCheckOut}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <LogOut className="h-3.5 w-3.5 text-slate-700" />
                Check Out ({personal.todayRecord.checkIn})
              </button>
            ) : (
              <StatusBadge status="Present" />
            )
          ) : null}
          <button
            type="button"
            onClick={() => onNavigate('employees')}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            Manage Employees
          </button>
        </div>
      </div>

      {/* KPI Metrics Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{card.label}</span>
                <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${card.tone}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-2.5 font-display text-2xl font-bold text-slate-900 tabular-nums">
                {card.value}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">{card.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Monthly Attendance Overview */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Monthly Attendance Overview
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Present, half-day, absent, and approved leave logs over the last 6 months
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap shrink-0"
            >
              View attendance
            </button>
          </div>
          <div className="mt-5 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.monthlyAttendanceOverview} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="present" name="Present" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="halfDay" name="Half Day" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="onLeave" name="On Leave" fill="#60a5fa" radius={[4, 4, 0, 0]} />
                <Bar dataKey="absent" name="Absent" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Employee Growth Chart */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Employee Growth Chart
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Cumulative organization headcount trajectory across the last 6 months
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap shrink-0"
            >
              Open reports
            </button>
          </div>
          <div className="mt-5 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.employeeGrowthChart} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="empGrowthFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="employees"
                  name="Total Headcount"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  fill="url(#empGrowthFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Row: Department Distribution & Recent Activities */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">Department Headcount</h2>
            <button
              type="button"
              onClick={() => onNavigate('departments')}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              Manage
            </button>
          </div>
          <div className="mt-4 space-y-3.5">
            {data.departmentBreakdown.length === 0 ? (
              <p className="text-sm text-slate-500">No departments created yet.</p>
            ) : (
              data.departmentBreakdown.map((dept) => {
                const pct = stats.activeEmployees
                  ? Math.round((dept.count / stats.activeEmployees) * 100)
                  : 0;
                return (
                  <div key={dept.code}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">
                        {dept.name} <span className="text-slate-400">· {dept.code}</span>
                      </span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {dept.count} ({pct}%)
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-blue-600 transition-all"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="font-display text-base font-semibold text-slate-900">Recent Activities</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Latest workforce, attendance, leave, and payroll events recorded in MongoDB
          </p>
          <div className="mt-4 divide-y divide-slate-100">
            {data.recentActivities.length === 0 ? (
              <p className="py-6 text-sm text-slate-500">No activities recorded yet.</p>
            ) : (
              data.recentActivities.map((item) => (
                <div key={item._id} className="flex items-start justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">
                      {item.action}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        · {item.entityType} · by {item.actorName}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">{item.details}</p>
                  </div>
                  <span className="text-xs text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                    {new Date(item.createdAt).toLocaleString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
