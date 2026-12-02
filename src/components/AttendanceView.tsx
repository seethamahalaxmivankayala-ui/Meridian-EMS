import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clock, List, LogIn, LogOut, Plus, Trash2, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { AttendanceRecord, AuthUser, Employee } from '../types';
import { Avatar } from './ui/Avatar';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { Pagination } from './ui/Pagination';
import { StatusBadge } from './ui/StatusBadge';
import { useToast } from './ui/Toast';

interface AttendanceViewProps {
  user: AuthUser;
}

export function AttendanceView({ user }: AttendanceViewProps) {
  const { showToast } = useToast();
  const isAdmin = user.role === 'super_admin' || user.role === 'hr_admin';
  const currentMonthStr = new Date().toISOString().slice(0, 7);
  const todayStr = new Date().toISOString().slice(0, 10);

  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [monthFilter, setMonthFilter] = useState(currentMonthStr);
  const [statusFilter, setStatusFilter] = useState('');
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'calendar'>('table');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [clocking, setClocking] = useState(false);
  const [markOpen, setMarkOpen] = useState(false);
  const [markForm, setMarkForm] = useState({
    employeeId: '',
    date: todayStr,
    status: 'Present' as AttendanceRecord['status'],
    checkIn: '09:00',
    checkOut: '17:30',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [deletingRecord, setDeletingRecord] = useState<AttendanceRecord | null>(null);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (monthFilter) qs.set('month', monthFilter);
      if (statusFilter) qs.set('status', statusFilter);
      if (isAdmin && employeeFilter) qs.set('employeeId', employeeFilter);

      const res = await apiRequest<{ records: AttendanceRecord[] }>(`/attendance?${qs.toString()}`);
      setRecords(res.records);
      setPage(1);

      if (isAdmin && employees.length === 0) {
        const empRes = await apiRequest<{ employees: Employee[] }>('/employees?limit=100');
        setEmployees(empRes.employees);
      }
    } catch (err) {
      showToast('Failed to load attendance', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [employeeFilter, employees.length, isAdmin, monthFilter, showToast, statusFilter]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  const myTodayRecord = useMemo(() => {
    if (!user.employeeId) return null;
    return records.find((r) => r.date === todayStr && r.employeeId?._id === user.employeeId) || null;
  }, [records, todayStr, user.employeeId]);

  const summary = useMemo(() => {
    return {
      present: records.filter((r) => r.status === 'Present').length,
      halfDay: records.filter((r) => r.status === 'Half Day').length,
      absent: records.filter((r) => r.status === 'Absent').length,
      onLeave: records.filter((r) => r.status === 'On Leave').length,
      totalHours: Math.round(records.reduce((s, r) => s + (r.workHours || 0), 0) * 10) / 10,
    };
  }, [records]);

  const paginatedRecords = useMemo(() => {
    const start = (page - 1) * pageSize;
    return records.slice(start, start + pageSize);
  }, [page, records]);

  // Calendar days for selected month
  const calendarDays = useMemo(() => {
    const [y, m] = monthFilter.split('-').map(Number);
    if (!y || !m) return { leadingEmpty: 0, days: [] as Array<{ dateStr: string; day: number; items: AttendanceRecord[] }> };
    const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const totalDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const days = [];
    for (let d = 1; d <= totalDays; d++) {
      const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const items = records.filter((r) => r.date === dateStr);
      days.push({ dateStr, day: d, items });
    }
    return { leadingEmpty: firstDow, days };
  }, [monthFilter, records]);

  async function handleCheckIn() {
    setClocking(true);
    try {
      await apiRequest('/attendance/check-in', { method: 'POST', body: JSON.stringify({}) });
      showToast('Checked in successfully', 'success');
      await loadAttendance();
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
      await loadAttendance();
    } catch (err) {
      showToast('Check-out failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setClocking(false);
    }
  }

  async function handleMarkAttendance(e: React.FormEvent) {
    e.preventDefault();
    if (!markForm.employeeId || !markForm.date) {
      showToast('Validation error', 'error', 'Employee and date are required.');
      return;
    }
    setSaving(true);
    try {
      await apiRequest('/attendance/mark', {
        method: 'POST',
        body: JSON.stringify(markForm),
      });
      showToast('Attendance saved', 'success');
      setMarkOpen(false);
      await loadAttendance();
    } catch (err) {
      showToast('Failed to save attendance', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRecord() {
    if (!deletingRecord) return;
    try {
      await apiRequest(`/attendance/${deletingRecord._id}`, { method: 'DELETE' });
      showToast('Attendance record removed', 'success');
      setDeletingRecord(null);
      await loadAttendance();
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : undefined);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Attendance Management</h1>
          <p className="mt-1 text-sm text-slate-600">
            Daily check-in/out logs, status tracking, monthly reports, and calendar view.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {user.employeeId ? (
            !myTodayRecord?.checkIn ? (
              <button
                type="button"
                disabled={clocking}
                onClick={handleCheckIn}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                <LogIn className="h-4 w-4" />
                Check In
              </button>
            ) : !myTodayRecord?.checkOut ? (
              <button
                type="button"
                disabled={clocking}
                onClick={handleCheckOut}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <LogOut className="h-4 w-4" />
                Check Out ({myTodayRecord.checkIn})
              </button>
            ) : (
              <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 tabular-nums">
                Today: {myTodayRecord.checkIn} – {myTodayRecord.checkOut}
              </span>
            )
          ) : null}

          {isAdmin ? (
            <button
              type="button"
              onClick={() => {
                setMarkForm({
                  employeeId: employees[0]?._id || '',
                  date: todayStr,
                  status: 'Present',
                  checkIn: '09:00',
                  checkOut: '17:30',
                  notes: '',
                });
                setMarkOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4 text-blue-600" />
              Mark Attendance
            </button>
          ) : null}
        </div>
      </div>

      {/* Monthly Summary Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Present Logs</p>
          <p className="mt-1 font-display text-xl font-bold text-emerald-600 tabular-nums">{summary.present}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Half Day</p>
          <p className="mt-1 font-display text-xl font-bold text-amber-600 tabular-nums">{summary.halfDay}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Absent</p>
          <p className="mt-1 font-display text-xl font-bold text-red-600 tabular-nums">{summary.absent}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">On Leave</p>
          <p className="mt-1 font-display text-xl font-bold text-blue-600 tabular-nums">{summary.onLeave}</p>
        </div>
        <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Logged Hours</p>
          <p className="mt-1 font-display text-xl font-bold text-slate-900 tabular-nums">{summary.totalHours}h</p>
        </div>
      </div>

      {/* Filters & View Mode Switch */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="month"
            aria-label="Filter by month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          />

          {isAdmin ? (
            <select
              aria-label="Filter by employee"
              value={employeeFilter}
              onChange={(e) => setEmployeeFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">All Employees</option>
              {employees.map((e) => (
                <option key={e._id} value={e._id}>
                  {e.fullName} ({e.employeeCode})
                </option>
              ))}
            </select>
          ) : null}

          <select
            aria-label="Filter by attendance status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All Statuses</option>
            <option value="Present">Present</option>
            <option value="Half Day">Half Day</option>
            <option value="Absent">Absent</option>
            <option value="On Leave">On Leave</option>
          </select>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              viewMode === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            History Table
          </button>
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              viewMode === 'calendar' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            Calendar View
          </button>
        </div>
      </div>

      {/* Table or Calendar View */}
      {viewMode === 'table' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Check In</th>
                  <th className="px-4 py-3">Check Out</th>
                  <th className="px-4 py-3 text-right">Work Hours</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Notes</th>
                  {isAdmin ? <th className="px-4 py-3 text-right">Actions</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  Array.from({ length: 5 }).map((_, idx) => (
                    <tr key={idx} className="animate-pulse">
                      <td colSpan={isAdmin ? 8 : 7} className="px-4 py-4">
                        <div className="h-5 rounded bg-slate-100" />
                      </td>
                    </tr>
                  ))
                ) : paginatedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={isAdmin ? 8 : 7} className="px-4 py-12 text-center text-sm text-slate-500">
                      No attendance records found for the selected period.
                    </td>
                  </tr>
                ) : (
                  paginatedRecords.map((rec) => (
                    <tr key={rec._id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {rec.date}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar
                            src={rec.employeeId?.photoUrl}
                            name={rec.employeeId?.fullName || 'Employee'}
                            size="sm"
                          />
                          <div>
                            <p className="text-sm font-medium text-slate-900">
                              {rec.employeeId?.fullName || 'Unknown'}
                            </p>
                            <p className="text-xs text-slate-500 font-mono">
                              {rec.employeeId?.employeeCode}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums">
                        {rec.checkIn || '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums">
                        {rec.checkOut || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-900 tabular-nums">
                        {rec.workHours ? `${rec.workHours}h` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={rec.status} />
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 max-w-xs truncate">
                        {rec.notes || '—'}
                      </td>
                      {isAdmin ? (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setDeletingRecord(rec)}
                            title="Delete record"
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            page={page}
            totalPages={Math.max(1, Math.ceil(records.length / pageSize))}
            totalItems={records.length}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="grid grid-cols-7 gap-2 text-center text-xs font-semibold text-slate-500 pb-3">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-2">
            {Array.from({ length: calendarDays.leadingEmpty }).map((_, idx) => (
              <div key={`empty-${idx}`} className="h-24 rounded-lg bg-slate-50/60" />
            ))}
            {calendarDays.days.map((d) => {
              const present = d.items.filter((i) => i.status === 'Present').length;
              const half = d.items.filter((i) => i.status === 'Half Day').length;
              const absent = d.items.filter((i) => i.status === 'Absent').length;
              const leave = d.items.filter((i) => i.status === 'On Leave').length;

              return (
                <div
                  key={d.dateStr}
                  className={`min-h-24 rounded-lg border p-2 text-xs ${
                    d.dateStr === todayStr ? 'border-blue-600 bg-blue-50/30' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-slate-800 tabular-nums">{d.day}</span>
                    {d.items.length > 0 ? (
                      <span className="text-[11px] text-slate-400 tabular-nums">{d.items.length}</span>
                    ) : null}
                  </div>
                  <div className="mt-1.5 space-y-1 text-[11px] tabular-nums">
                    {present > 0 ? (
                      <div className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700 font-medium">
                        {present} Present
                      </div>
                    ) : null}
                    {half > 0 ? (
                      <div className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800 font-medium">
                        {half} Half Day
                      </div>
                    ) : null}
                    {leave > 0 ? (
                      <div className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-700 font-medium">
                        {leave} On Leave
                      </div>
                    ) : null}
                    {absent > 0 ? (
                      <div className="rounded bg-red-50 px-1.5 py-0.5 text-red-700 font-medium">
                        {absent} Absent
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Mark Attendance Modal */}
      {markOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-lg font-bold text-slate-900">Mark Employee Attendance</h2>
              <button
                type="button"
                onClick={() => setMarkOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleMarkAttendance} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Employee *</label>
                <select
                  required
                  value={markForm.employeeId}
                  onChange={(e) => setMarkForm({ ...markForm, employeeId: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Select employee...</option>
                  {employees.map((e) => (
                    <option key={e._id} value={e._id}>
                      {e.fullName} ({e.employeeCode})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={markForm.date}
                    onChange={(e) => setMarkForm({ ...markForm, date: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status *</label>
                  <select
                    value={markForm.status}
                    onChange={(e) =>
                      setMarkForm({ ...markForm, status: e.target.value as AttendanceRecord['status'] })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <option value="Present">Present</option>
                    <option value="Half Day">Half Day</option>
                    <option value="Absent">Absent</option>
                    <option value="On Leave">On Leave</option>
                  </select>
                </div>
              </div>
              {markForm.status === 'Present' || markForm.status === 'Half Day' ? (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Check In</label>
                    <input
                      type="time"
                      value={markForm.checkIn}
                      onChange={(e) => setMarkForm({ ...markForm, checkIn: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Check Out</label>
                    <input
                      type="time"
                      value={markForm.checkOut}
                      onChange={(e) => setMarkForm({ ...markForm, checkOut: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              ) : null}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={markForm.notes}
                  onChange={(e) => setMarkForm({ ...markForm, notes: e.target.value })}
                  placeholder="Optional attendance note"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setMarkOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  <Clock className="h-4 w-4" />
                  {saving ? 'Saving...' : 'Save Attendance'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(deletingRecord)}
        title="Delete Attendance Record"
        message={`Remove attendance record for ${deletingRecord?.employeeId?.fullName} on ${deletingRecord?.date}?`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeletingRecord(null)}
        onConfirm={handleDeleteRecord}
      />
    </div>
  );
}
