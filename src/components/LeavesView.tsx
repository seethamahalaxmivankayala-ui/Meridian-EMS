import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Check, Trash2, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { AuthUser, Employee, LeaveRequest } from '../types';
import { Avatar } from './ui/Avatar';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { Pagination } from './ui/Pagination';
import { StatusBadge } from './ui/StatusBadge';
import { useToast } from './ui/Toast';

interface LeavesViewProps {
  user: AuthUser;
}

export function LeavesView({ user }: LeavesViewProps) {
  const { showToast } = useToast();
  const isAdmin = user.role === 'super_admin' || user.role === 'hr_admin';

  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [balances, setBalances] = useState<{ annual: number; sick: number; personal: number } | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const todayStr = new Date().toISOString().slice(0, 10);
  const [applyOpen, setApplyOpen] = useState(false);
  const [applyForm, setApplyForm] = useState({
    employeeId: user.employeeId || '',
    leaveType: 'Annual' as LeaveRequest['leaveType'],
    startDate: todayStr,
    endDate: todayStr,
    reason: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const [reviewingLeave, setReviewingLeave] = useState<{
    leave: LeaveRequest;
    decision: 'Approved' | 'Rejected';
  } | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewLoading, setReviewLoading] = useState(false);

  const [cancellingLeave, setCancellingLeave] = useState<LeaveRequest | null>(null);

  const loadLeaves = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (typeFilter) qs.set('leaveType', typeFilter);

      const res = await apiRequest<{
        leaves: LeaveRequest[];
        balances: { annual: number; sick: number; personal: number } | null;
      }>(`/leaves?${qs.toString()}`);

      setLeaves(res.leaves);
      setBalances(res.balances);
      setPage(1);

      if (isAdmin && employees.length === 0) {
        const empRes = await apiRequest<{ employees: Employee[] }>('/employees?limit=100');
        setEmployees(empRes.employees);
      }
    } catch (err) {
      showToast('Failed to load leave requests', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [employees.length, isAdmin, showToast, statusFilter, typeFilter]);

  useEffect(() => {
    loadLeaves();
  }, [loadLeaves]);

  const requestedDays = useMemo(() => {
    const start = new Date(`${applyForm.startDate}T00:00:00Z`);
    const end = new Date(`${applyForm.endDate}T00:00:00Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 0;
    return Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  }, [applyForm.endDate, applyForm.startDate]);

  const paginatedLeaves = useMemo(() => {
    const start = (page - 1) * pageSize;
    return leaves.slice(start, start + pageSize);
  }, [leaves, page]);

  async function handleApplyLeave(e: React.FormEvent) {
    e.preventDefault();
    if (requestedDays <= 0) {
      showToast('Validation error', 'error', 'End date must be on or after start date.');
      return;
    }
    if (!applyForm.reason.trim()) {
      showToast('Validation error', 'error', 'Please enter a reason for leave.');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/leaves', {
        method: 'POST',
        body: JSON.stringify(applyForm),
      });
      showToast('Leave application submitted', 'success');
      setApplyOpen(false);
      await loadLeaves();
    } catch (err) {
      showToast('Submission failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReviewDecision(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewingLeave) return;
    setReviewLoading(true);
    try {
      await apiRequest(`/leaves/${reviewingLeave.leave._id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: reviewingLeave.decision,
          reviewNote,
        }),
      });
      showToast(
        `Leave ${reviewingLeave.decision.toLowerCase()}`,
        'success',
        `${reviewingLeave.leave.employeeId?.fullName}'s request updated.`
      );
      setReviewingLeave(null);
      setReviewNote('');
      await loadLeaves();
    } catch (err) {
      showToast('Review failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setReviewLoading(false);
    }
  }

  async function handleCancelLeave() {
    if (!cancellingLeave) return;
    try {
      await apiRequest(`/leaves/${cancellingLeave._id}`, { method: 'DELETE' });
      showToast('Leave request removed', 'success');
      setCancellingLeave(null);
      await loadLeaves();
    } catch (err) {
      showToast('Failed to remove request', 'error', err instanceof Error ? err.message : undefined);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Leave Management</h1>
          <p className="mt-1 text-sm text-slate-600">
            Track leave balances, submit time-off requests, and process team approvals.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setApplyForm({
              employeeId: user.employeeId || employees[0]?._id || '',
              leaveType: 'Annual',
              startDate: todayStr,
              endDate: todayStr,
              reason: '',
            });
            setApplyOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          <CalendarPlus className="h-4 w-4" />
          Apply for Leave
        </button>
      </div>

      {/* Leave Balances (when linked to employee profile) */}
      {balances ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Annual Leave Balance</p>
            <p className="mt-2 font-display text-2xl font-bold text-blue-600 tabular-nums">
              {balances.annual} days
            </p>
            <p className="mt-1 text-xs text-slate-500">Paid vacation &amp; personal time</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Sick Leave Balance</p>
            <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {balances.sick} days
            </p>
            <p className="mt-1 text-xs text-slate-500">Medical &amp; recovery allowance</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Personal Leave Balance</p>
            <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {balances.personal} days
            </p>
            <p className="mt-1 text-xs text-slate-500">Discretionary personal days</p>
          </div>
        </div>
      ) : null}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">All Statuses</option>
          <option value="Pending">Pending</option>
          <option value="Approved">Approved</option>
          <option value="Rejected">Rejected</option>
        </select>
        <select
          aria-label="Filter by leave type"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">All Leave Types</option>
          <option value="Annual">Annual</option>
          <option value="Sick">Sick</option>
          <option value="Personal">Personal</option>
          <option value="Unpaid">Unpaid</option>
        </select>
      </div>

      {/* Leave History Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Leave Type</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3 text-right">Days</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={7} className="px-4 py-4">
                      <div className="h-5 rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : paginatedLeaves.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-500">
                    No leave requests found matching your filters.
                  </td>
                </tr>
              ) : (
                paginatedLeaves.map((leave) => (
                  <tr key={leave._id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar
                          src={leave.employeeId?.photoUrl}
                          name={leave.employeeId?.fullName || 'Employee'}
                          size="sm"
                        />
                        <div>
                          <p className="text-sm font-medium text-slate-900">
                            {leave.employeeId?.fullName || 'Employee'}
                          </p>
                          <p className="text-xs text-slate-500 font-mono">
                            {leave.employeeId?.employeeCode}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-slate-800">{leave.leaveType}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {leave.startDate} → {leave.endDate}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {leave.days}d
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <p className="truncate text-xs text-slate-700" title={leave.reason}>
                        {leave.reason}
                      </p>
                      {leave.reviewNote ? (
                        <p className="truncate text-[11px] text-slate-400">Note: {leave.reviewNote}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={leave.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {isAdmin && leave.status === 'Pending' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setReviewNote('');
                                setReviewingLeave({ leave, decision: 'Approved' });
                              }}
                              title="Approve Leave"
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReviewNote('');
                                setReviewingLeave({ leave, decision: 'Rejected' });
                              }}
                              title="Reject Leave"
                              className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
                            >
                              <X className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </>
                        ) : null}

                        {(isAdmin || leave.status === 'Pending') ? (
                          <button
                            type="button"
                            onClick={() => setCancellingLeave(leave)}
                            title="Delete / Cancel Request"
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={page}
          totalPages={Math.max(1, Math.ceil(leaves.length / pageSize))}
          totalItems={leaves.length}
          pageSize={pageSize}
          onPageChange={setPage}
        />
      </div>

      {/* Apply for Leave Modal */}
      {applyOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-lg font-bold text-slate-900">Apply for Leave</h2>
              <button
                type="button"
                onClick={() => setApplyOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleApplyLeave} className="p-6 space-y-4">
              {isAdmin ? (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Employee</label>
                  <select
                    required
                    value={applyForm.employeeId}
                    onChange={(e) => setApplyForm({ ...applyForm, employeeId: e.target.value })}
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
              ) : null}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Leave Type</label>
                <select
                  value={applyForm.leaveType}
                  onChange={(e) =>
                    setApplyForm({ ...applyForm, leaveType: e.target.value as LeaveRequest['leaveType'] })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="Annual">Annual Leave</option>
                  <option value="Sick">Sick Leave</option>
                  <option value="Personal">Personal Leave</option>
                  <option value="Unpaid">Unpaid Leave</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
                  <input
                    type="date"
                    required
                    value={applyForm.startDate}
                    onChange={(e) => setApplyForm({ ...applyForm, startDate: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">End Date</label>
                  <input
                    type="date"
                    required
                    value={applyForm.endDate}
                    onChange={(e) => setApplyForm({ ...applyForm, endDate: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 tabular-nums">
                Requested Duration: <strong className="text-slate-900">{requestedDays} day(s)</strong>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Reason *</label>
                <textarea
                  rows={3}
                  required
                  value={applyForm.reason}
                  onChange={(e) => setApplyForm({ ...applyForm, reason: e.target.value })}
                  placeholder="Provide details for your leave request..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setApplyOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || requestedDays <= 0}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Admin Approve / Reject Review Modal */}
      {reviewingLeave ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {reviewingLeave.decision === 'Approved' ? 'Approve Leave Request' : 'Reject Leave Request'}
              </h2>
              <button
                type="button"
                onClick={() => setReviewingLeave(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleReviewDecision} className="p-6 space-y-4">
              <p className="text-sm text-slate-600">
                {reviewingLeave.decision === 'Approved' ? 'Approve' : 'Reject'}{' '}
                <strong className="text-slate-900">{reviewingLeave.leave.days} day(s)</strong> of{' '}
                {reviewingLeave.leave.leaveType} leave for{' '}
                <strong className="text-slate-900">{reviewingLeave.leave.employeeId?.fullName}</strong> (
                {reviewingLeave.leave.startDate} to {reviewingLeave.leave.endDate})?
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Review Note (optional)</label>
                <textarea
                  rows={2}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Add an optional note for the employee..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setReviewingLeave(null)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reviewLoading}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold text-white ${
                    reviewingLeave.decision === 'Approved'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  {reviewLoading ? 'Processing...' : `Confirm ${reviewingLeave.decision}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(cancellingLeave)}
        title="Remove Leave Request"
        message={`Remove the ${cancellingLeave?.leaveType} leave request (${cancellingLeave?.startDate} to ${cancellingLeave?.endDate})?`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setCancellingLeave(null)}
        onConfirm={handleCancelLeave}
      />
    </div>
  );
}
