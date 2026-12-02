import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { exportPayslipPDF, formatCurrency, formatMonthYear } from '../lib/exportUtils';
import type { AuthUser, Employee, PayrollRecord } from '../types';
import { Avatar } from './ui/Avatar';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { Pagination } from './ui/Pagination';
import { StatusBadge } from './ui/StatusBadge';
import { useToast } from './ui/Toast';

interface PayrollViewProps {
  user: AuthUser;
}

export function PayrollView({ user }: PayrollViewProps) {
  const { showToast } = useToast();
  const isAdmin = user.role === 'super_admin' || user.role === 'hr_admin';
  const now = new Date();

  const [records, setRecords] = useState<PayrollRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [monthFilter, setMonthFilter] = useState<number | ''>('');
  const [yearFilter, setYearFilter] = useState<number>(now.getUTCFullYear());
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [generateOpen, setGenerateOpen] = useState(false);
  const [genForm, setGenForm] = useState({
    month: now.getUTCMonth() + 1,
    year: now.getUTCFullYear(),
    employeeId: '',
    bonusOverride: '',
    notes: '',
  });
  const [generating, setGenerating] = useState(false);

  const [editingRecord, setEditingRecord] = useState<PayrollRecord | null>(null);
  const [editForm, setEditForm] = useState({
    basicSalary: 0,
    allowances: 0,
    deductions: 0,
    bonus: 0,
    notes: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const [payslipRecord, setPayslipRecord] = useState<PayrollRecord | null>(null);
  const [markingPaid, setMarkingPaid] = useState<PayrollRecord | null>(null);
  const [deletingRecord, setDeletingRecord] = useState<PayrollRecord | null>(null);

  const loadPayroll = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (monthFilter) qs.set('month', String(monthFilter));
      if (yearFilter) qs.set('year', String(yearFilter));
      if (statusFilter) qs.set('paidStatus', statusFilter);

      const res = await apiRequest<{ records: PayrollRecord[] }>(`/payroll?${qs.toString()}`);
      setRecords(res.records);
      setPage(1);

      if (isAdmin && employees.length === 0) {
        const empRes = await apiRequest<{ employees: Employee[] }>('/employees?limit=100');
        setEmployees(empRes.employees);
      }
    } catch (err) {
      showToast('Failed to load payroll', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [employees.length, isAdmin, monthFilter, showToast, statusFilter, yearFilter]);

  useEffect(() => {
    loadPayroll();
  }, [loadPayroll]);

  const filteredRecords = useMemo(() => {
    if (!search.trim()) return records;
    const q = search.trim().toLowerCase();
    return records.filter(
      (r) =>
        r.employeeId?.fullName?.toLowerCase().includes(q) ||
        r.employeeId?.employeeCode?.toLowerCase().includes(q) ||
        r.payslipNumber.toLowerCase().includes(q)
    );
  }, [records, search]);

  const paginatedRecords = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, page]);

  const totals = useMemo(() => {
    return {
      gross: filteredRecords.reduce((s, r) => s + r.basicSalary + r.allowances + r.bonus, 0),
      deductions: filteredRecords.reduce((s, r) => s + r.deductions, 0),
      net: filteredRecords.reduce((s, r) => s + r.netSalary, 0),
      paidCount: filteredRecords.filter((r) => r.paidStatus === 'Paid').length,
    };
  }, [filteredRecords]);

  async function handleGeneratePayroll(e: React.FormEvent) {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await apiRequest<{ message: string }>('/payroll/generate', {
        method: 'POST',
        body: JSON.stringify({
          month: Number(genForm.month),
          year: Number(genForm.year),
          employeeId: genForm.employeeId || undefined,
          bonusOverride: genForm.bonusOverride !== '' ? Number(genForm.bonusOverride) : undefined,
          notes: genForm.notes,
        }),
      });
      showToast('Payroll calculated', 'success', res.message);
      setGenerateOpen(false);
      setMonthFilter(Number(genForm.month));
      setYearFilter(Number(genForm.year));
      await loadPayroll();
    } catch (err) {
      showToast('Generation failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setGenerating(false);
    }
  }

  function openEditModal(rec: PayrollRecord) {
    setEditingRecord(rec);
    setEditForm({
      basicSalary: rec.basicSalary,
      allowances: rec.allowances,
      deductions: rec.deductions,
      bonus: rec.bonus,
      notes: rec.notes || '',
    });
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRecord) return;
    setSavingEdit(true);
    try {
      await apiRequest(`/payroll/${editingRecord._id}`, {
        method: 'PUT',
        body: JSON.stringify(editForm),
      });
      showToast('Payroll updated', 'success');
      setEditingRecord(null);
      await loadPayroll();
    } catch (err) {
      showToast('Update failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmMarkPaid() {
    if (!markingPaid) return;
    try {
      await apiRequest(`/payroll/${markingPaid._id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ paidStatus: 'Paid' }),
      });
      showToast('Payslip marked as Paid', 'success', markingPaid.payslipNumber);
      setMarkingPaid(null);
      await loadPayroll();
    } catch (err) {
      showToast('Status update failed', 'error', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleDeletePayroll() {
    if (!deletingRecord) return;
    try {
      await apiRequest(`/payroll/${deletingRecord._id}`, { method: 'DELETE' });
      showToast('Payroll record deleted', 'success');
      setDeletingRecord(null);
      await loadPayroll();
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : undefined);
    }
  }

  const liveNetEdit = Math.max(
    0,
    (Number(editForm.basicSalary) || 0) +
      (Number(editForm.allowances) || 0) +
      (Number(editForm.bonus) || 0) -
      (Number(editForm.deductions) || 0)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {isAdmin ? 'Payroll Management' : 'Salary History & Payslips'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {isAdmin
              ? 'Calculate monthly compensation, adjust bonuses or deductions, disburse payments, and generate PDF payslips.'
              : 'Review your monthly salary breakdowns and download official PDF payslips.'}
          </p>
        </div>

        {isAdmin ? (
          <button
            type="button"
            onClick={() => setGenerateOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Calculator className="h-4 w-4" />
            Calculate Monthly Payroll
          </button>
        ) : null}
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Gross Earnings</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {formatCurrency(totals.gross)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Deductions</p>
          <p className="mt-2 font-display text-2xl font-bold text-red-600 tabular-nums">
            -{formatCurrency(totals.deductions)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Net Payable Total</p>
          <p className="mt-2 font-display text-2xl font-bold text-blue-600 tabular-nums">
            {formatCurrency(totals.net)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Paid Payslips</p>
          <p className="mt-2 font-display text-2xl font-bold text-emerald-600 tabular-nums">
            {totals.paidCount} / {filteredRecords.length}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by employee name, ID, or payslip number..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value ? Number(e.target.value) : '')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All Months</option>
            {Array.from({ length: 12 }).map((_, i) => (
              <option key={i + 1} value={i + 1}>
                {new Date(Date.UTC(2026, i, 1)).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by year"
            value={yearFilter}
            onChange={(e) => setYearFilter(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          >
            {[now.getUTCFullYear() - 1, now.getUTCFullYear(), now.getUTCFullYear() + 1].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by payment status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All Statuses</option>
            <option value="Processed">Processed</option>
            <option value="Paid">Paid</option>
            <option value="Draft">Draft</option>
          </select>
        </div>
      </div>

      {/* Payroll Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Payslip #</th>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Pay Period</th>
                <th className="px-4 py-3 text-right">Basic</th>
                <th className="px-4 py-3 text-right">Allowances</th>
                <th className="px-4 py-3 text-right">Bonus</th>
                <th className="px-4 py-3 text-right">Deductions</th>
                <th className="px-4 py-3 text-right">Net Salary</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={10} className="px-4 py-4">
                      <div className="h-5 rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : paginatedRecords.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-sm text-slate-500">
                    No payroll records found for this filter selection.
                  </td>
                </tr>
              ) : (
                paginatedRecords.map((rec) => (
                  <tr key={rec._id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                      {rec.payslipNumber}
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
                          <p className="text-xs text-slate-500 font-mono">{rec.employeeId?.employeeCode}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                      {formatMonthYear(rec.month, rec.year)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {formatCurrency(rec.basicSalary)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {formatCurrency(rec.allowances)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-emerald-700 tabular-nums">
                      +{formatCurrency(rec.bonus)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-red-600 tabular-nums">
                      -{formatCurrency(rec.deductions)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-bold text-slate-900 tabular-nums">
                      {formatCurrency(rec.netSalary)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={rec.paidStatus} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setPayslipRecord(rec)}
                          title="View Payslip"
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                        >
                          <FileText className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => exportPayslipPDF(rec)}
                          title="Download Payslip PDF"
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                        {isAdmin ? (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(rec)}
                              title="Adjust Salary Breakdown"
                              className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                            {rec.paidStatus !== 'Paid' ? (
                              <button
                                type="button"
                                onClick={() => setMarkingPaid(rec)}
                                title="Mark as Paid"
                                className="rounded p-1.5 text-emerald-600 hover:bg-emerald-50"
                              >
                                <CheckCircle2 className="h-4 w-4" />
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => setDeletingRecord(rec)}
                              title="Delete Payroll Entry"
                              className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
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
          totalPages={Math.max(1, Math.ceil(filteredRecords.length / pageSize))}
          totalItems={filteredRecords.length}
          pageSize={pageSize}
          onPageChange={setPage}
        />
      </div>

      {/* Generate Monthly Payroll Modal */}
      {generateOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-lg font-bold text-slate-900">Calculate Monthly Payroll</h2>
              <button
                type="button"
                onClick={() => setGenerateOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleGeneratePayroll} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Month</label>
                  <select
                    value={genForm.month}
                    onChange={(e) => setGenForm({ ...genForm, month: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {Array.from({ length: 12 }).map((_, i) => (
                      <option key={i + 1} value={i + 1}>
                        {new Date(Date.UTC(2026, i, 1)).toLocaleDateString('en-US', {
                          month: 'long',
                          timeZone: 'UTC',
                        })}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Year</label>
                  <input
                    type="number"
                    min={2020}
                    max={2040}
                    value={genForm.year}
                    onChange={(e) => setGenForm({ ...genForm, year: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Target Employee (leave blank for all active employees)
                </label>
                <select
                  value={genForm.employeeId}
                  onChange={(e) => setGenForm({ ...genForm, employeeId: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">All Active Employees</option>
                  {employees
                    .filter((e) => e.status === 'Active')
                    .map((e) => (
                      <option key={e._id} value={e._id}>
                        {e.fullName} ({e.employeeCode})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Bonus Override ($ — optional)
                </label>
                <input
                  type="number"
                  min={0}
                  value={genForm.bonusOverride}
                  onChange={(e) => setGenForm({ ...genForm, bonusOverride: e.target.value })}
                  placeholder="Uses employee default bonus if blank"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Payroll Cycle Notes</label>
                <input
                  type="text"
                  value={genForm.notes}
                  onChange={(e) => setGenForm({ ...genForm, notes: e.target.value })}
                  placeholder="e.g. Standard monthly run"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setGenerateOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={generating}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  {generating ? 'Calculating...' : 'Run Calculation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Edit Payroll Breakdown Modal */}
      {editingRecord ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">Adjust Salary Components</h2>
                <p className="text-xs text-slate-500">
                  {editingRecord.employeeId?.fullName} · {formatMonthYear(editingRecord.month, editingRecord.year)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Basic Salary ($)</label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.basicSalary}
                    onChange={(e) => setEditForm({ ...editForm, basicSalary: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Allowances ($)</label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.allowances}
                    onChange={(e) => setEditForm({ ...editForm, allowances: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Bonus ($)</label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.bonus}
                    onChange={(e) => setEditForm({ ...editForm, bonus: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Deductions ($)</label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.deductions}
                    onChange={(e) => setEditForm({ ...editForm, deductions: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-blue-900">Calculated Net Salary</span>
                <span className="font-mono text-base font-bold text-blue-700 tabular-nums">
                  {formatCurrency(liveNetEdit)}
                </span>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={editForm.notes}
                  onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setEditingRecord(null)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Payslip Preview Modal */}
      {payslipRecord ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between bg-slate-900 px-6 py-5 text-white">
              <div>
                <p className="text-xs font-medium text-blue-300">Official Salary Payslip</p>
                <h2 className="font-display text-lg font-bold">
                  {formatMonthYear(payslipRecord.month, payslipRecord.year)}
                </h2>
              </div>
              <div className="text-right">
                <p className="font-mono text-xs text-slate-300">{payslipRecord.payslipNumber}</p>
                <button
                  type="button"
                  onClick={() => setPayslipRecord(null)}
                  className="mt-1 rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <p className="font-semibold text-slate-900">{payslipRecord.employeeId?.fullName}</p>
                  <p className="text-xs text-slate-500">
                    {payslipRecord.employeeId?.employeeCode} · {payslipRecord.employeeId?.designation}
                  </p>
                </div>
                <StatusBadge status={payslipRecord.paidStatus} />
              </div>

              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600">Basic Salary</span>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    {formatCurrency(payslipRecord.basicSalary)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Allowances</span>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    {formatCurrency(payslipRecord.allowances)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Bonus</span>
                  <span className="font-mono font-medium text-emerald-700 tabular-nums">
                    +{formatCurrency(payslipRecord.bonus)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Tax &amp; Deductions</span>
                  <span className="font-mono font-medium text-red-600 tabular-nums">
                    -{formatCurrency(payslipRecord.deductions)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-bold">
                  <span className="text-slate-900">Net Payable</span>
                  <span className="font-mono text-blue-600 tabular-nums">
                    {formatCurrency(payslipRecord.netSalary)}
                  </span>
                </div>
              </div>

              <p className="text-xs text-slate-500 tabular-nums">
                Attendance recorded: {payslipRecord.presentDays} of {payslipRecord.workingDays} working days.
              </p>

              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setPayslipRecord(null)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => exportPayslipPDF(payslipRecord)}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  <Download className="h-4 w-4" />
                  Download PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(markingPaid)}
        title="Confirm Salary Disbursement"
        message={`Mark payslip ${markingPaid?.payslipNumber} (${formatCurrency(markingPaid?.netSalary || 0)}) for ${markingPaid?.employeeId?.fullName} as Paid?`}
        confirmLabel="Mark as Paid"
        onCancel={() => setMarkingPaid(null)}
        onConfirm={handleConfirmMarkPaid}
      />

      <ConfirmDialog
        open={Boolean(deletingRecord)}
        title="Delete Payroll Entry"
        message={`Delete payslip ${deletingRecord?.payslipNumber} for ${deletingRecord?.employeeId?.fullName}?`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeletingRecord(null)}
        onConfirm={handleDeletePayroll}
      />
    </div>
  );
}
