import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  exportReportToExcel,
  exportReportToPDF,
  formatCurrency,
  formatMonthYear,
} from '../lib/exportUtils';
import type { Department } from '../types';
import { useToast } from './ui/Toast';

type ReportType = 'employees' | 'attendance' | 'leaves' | 'departments' | 'payroll';

const REPORT_TABS: Array<{ id: ReportType; label: string }> = [
  { id: 'employees', label: 'Employee Reports' },
  { id: 'attendance', label: 'Attendance Reports' },
  { id: 'leaves', label: 'Leave Reports' },
  { id: 'departments', label: 'Department Reports' },
  { id: 'payroll', label: 'Payroll Reports' },
];

export function ReportsView() {
  const { showToast } = useToast();
  const currentMonthStr = new Date().toISOString().slice(0, 7);

  const [reportType, setReportType] = useState<ReportType>('employees');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState(currentMonthStr);
  const [statusFilter, setStatusFilter] = useState('');
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<{ departments: Department[] }>('/departments')
      .then((res) => setDepartments(res.departments))
      .catch(() => {});
  }, []);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (departmentFilter) qs.set('departmentId', departmentFilter);
      if (monthFilter) qs.set('month', monthFilter);
      if (statusFilter) qs.set('status', statusFilter);

      const res = await apiRequest<{ type: ReportType; rows: Array<Record<string, unknown>> }>(
        `/reports/${reportType}?${qs.toString()}`
      );
      setRows(res.rows);
    } catch (err) {
      showToast('Failed to load report', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [departmentFilter, monthFilter, reportType, showToast, statusFilter]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const formattedTable = useMemo(() => {
    if (reportType === 'employees') {
      return {
        title: 'Employee Workforce Report',
        columns: ['ID', 'Name', 'Email', 'Department', 'Designation', 'Joining Date', 'Basic Salary', 'Status'],
        body: rows.map((r) => {
          const dept = r.departmentId as { name?: string } | undefined;
          const sal = r.salary as { basic?: number } | undefined;
          return [
            String(r.employeeCode || ''),
            String(r.fullName || ''),
            String(r.email || ''),
            String(dept?.name || '—'),
            String(r.designation || ''),
            r.joiningDate ? new Date(String(r.joiningDate)).toLocaleDateString('en-US') : '—',
            formatCurrency(sal?.basic || 0),
            String(r.status || ''),
          ];
        }),
      };
    }

    if (reportType === 'attendance') {
      return {
        title: 'Attendance Log Report',
        columns: ['Date', 'Employee ID', 'Name', 'Department', 'Check In', 'Check Out', 'Hours', 'Status'],
        body: rows.map((r) => {
          const emp = r.employeeId as {
            employeeCode?: string;
            fullName?: string;
            departmentId?: { name?: string };
          } | null;
          return [
            String(r.date || ''),
            String(emp?.employeeCode || '—'),
            String(emp?.fullName || '—'),
            String(emp?.departmentId?.name || '—'),
            String(r.checkIn || '—'),
            String(r.checkOut || '—'),
            `${Number(r.workHours || 0)}h`,
            String(r.status || ''),
          ];
        }),
      };
    }

    if (reportType === 'leaves') {
      return {
        title: 'Leave Requests Report',
        columns: ['Employee ID', 'Name', 'Department', 'Leave Type', 'Start Date', 'End Date', 'Days', 'Status'],
        body: rows.map((r) => {
          const emp = r.employeeId as {
            employeeCode?: string;
            fullName?: string;
            departmentId?: { name?: string };
          } | null;
          return [
            String(emp?.employeeCode || '—'),
            String(emp?.fullName || '—'),
            String(emp?.departmentId?.name || '—'),
            String(r.leaveType || ''),
            String(r.startDate || ''),
            String(r.endDate || ''),
            Number(r.days || 0),
            String(r.status || ''),
          ];
        }),
      };
    }

    if (reportType === 'departments') {
      return {
        title: 'Department Summary Report',
        columns: ['Code', 'Department', 'Manager', 'Location', 'Total Staff', 'Active Staff', 'Annual Budget', 'Monthly Base Payroll'],
        body: rows.map((r) => [
          String(r.code || ''),
          String(r.name || ''),
          String(r.manager || 'Unassigned'),
          String(r.location || ''),
          Number(r.totalEmployees || 0),
          Number(r.activeEmployees || 0),
          formatCurrency(Number(r.budget || 0)),
          formatCurrency(Number(r.monthlyPayroll || 0)),
        ]),
      };
    }

    return {
      title: 'Payroll Disbursement Report',
      columns: ['Payslip #', 'Employee ID', 'Name', 'Period', 'Basic', 'Allowances', 'Bonus', 'Deductions', 'Net Salary', 'Status'],
      body: rows.map((r) => {
        const emp = r.employeeId as { employeeCode?: string; fullName?: string } | null;
        return [
          String(r.payslipNumber || ''),
          String(emp?.employeeCode || '—'),
          String(emp?.fullName || '—'),
          formatMonthYear(Number(r.month || 1), Number(r.year || 2026)),
          formatCurrency(Number(r.basicSalary || 0)),
          formatCurrency(Number(r.allowances || 0)),
          formatCurrency(Number(r.bonus || 0)),
          formatCurrency(Number(r.deductions || 0)),
          formatCurrency(Number(r.netSalary || 0)),
          String(r.paidStatus || ''),
        ];
      }),
    };
  }, [reportType, rows]);

  async function handleExportExcel() {
    try {
      await exportReportToExcel({
        sheetName: formattedTable.title,
        columns: formattedTable.columns,
        rows: formattedTable.body,
        fileName: `meridian_${reportType}_report`,
      });
      showToast('Excel report downloaded', 'success');
    } catch (err) {
      showToast('Excel export failed', 'error', err instanceof Error ? err.message : undefined);
    }
  }

  function handleExportPDF() {
    try {
      exportReportToPDF({
        title: formattedTable.title,
        subtitle: `Total Records: ${formattedTable.body.length}`,
        columns: formattedTable.columns,
        rows: formattedTable.body,
        fileName: `meridian_${reportType}_report`,
      });
      showToast('PDF report downloaded', 'success');
    } catch (err) {
      showToast('PDF export failed', 'error', err instanceof Error ? err.message : undefined);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Workforce Reports</h1>
          <p className="mt-1 text-sm text-slate-600">
            Generate filtered operational reports and export directly to PDF or Excel (.xlsx).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={loading || formattedTable.body.length === 0}
            onClick={handleExportPDF}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <FileText className="h-4 w-4 text-red-600" />
            Export PDF
          </button>
          <button
            type="button"
            disabled={loading || formattedTable.body.length === 0}
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Excel
          </button>
        </div>
      </div>

      {/* Report Type Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5">
        {REPORT_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setReportType(tab.id);
              setStatusFilter('');
            }}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              reportType === tab.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Contextual Filters */}
      {reportType !== 'departments' ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
          {(reportType === 'attendance' || reportType === 'payroll') ? (
            <input
              type="month"
              aria-label="Filter by month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            />
          ) : null}

          {(reportType === 'employees' || reportType === 'attendance') ? (
            <select
              aria-label="Filter by department"
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.name}
                </option>
              ))}
            </select>
          ) : null}

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All Statuses</option>
            {reportType === 'employees' ? (
              <>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </>
            ) : null}
            {reportType === 'attendance' ? (
              <>
                <option value="Present">Present</option>
                <option value="Half Day">Half Day</option>
                <option value="Absent">Absent</option>
                <option value="On Leave">On Leave</option>
              </>
            ) : null}
            {reportType === 'leaves' ? (
              <>
                <option value="Pending">Pending</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
              </>
            ) : null}
            {reportType === 'payroll' ? (
              <>
                <option value="Processed">Processed</option>
                <option value="Paid">Paid</option>
                <option value="Draft">Draft</option>
              </>
            ) : null}
          </select>
        </div>
      ) : null}

      {/* Report Data Grid */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="font-display text-sm font-semibold text-slate-900">{formattedTable.title}</h2>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {formattedTable.body.length} record(s)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                {formattedTable.columns.map((col) => (
                  <th key={col} className="px-4 py-3 whitespace-nowrap">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={formattedTable.columns.length} className="px-4 py-4">
                      <div className="h-5 rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : formattedTable.body.length === 0 ? (
                <tr>
                  <td colSpan={formattedTable.columns.length} className="px-4 py-12 text-center text-sm text-slate-500">
                    No records match the selected report filters.
                  </td>
                </tr>
              ) : (
                formattedTable.body.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/80">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-4 py-3 text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
