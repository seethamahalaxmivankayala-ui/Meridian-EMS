import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Edit3, MapPin, Plus, Trash2, UserCheck, Users, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatCurrency } from '../lib/exportUtils';
import type { AuthUser, Department, Employee } from '../types';
import { Avatar } from './ui/Avatar';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { StatusBadge } from './ui/StatusBadge';
import { useToast } from './ui/Toast';

interface DepartmentsViewProps {
  user: AuthUser;
}

export function DepartmentsView({ user }: DepartmentsViewProps) {
  const { showToast } = useToast();
  const isAdmin = user.role === 'super_admin' || user.role === 'hr_admin';

  const [departments, setDepartments] = useState<Department[]>([]);
  const [allEmployees, setAllEmployees] = useState<Employee[]>([]);
  const [selectedDeptId, setSelectedDeptId] = useState<string>('');
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [form, setForm] = useState({
    name: '',
    code: '',
    description: '',
    location: 'Headquarters',
    budget: 250000,
    managerId: '',
  });
  const [saving, setSaving] = useState(false);

  const [assignModalDept, setAssignModalDept] = useState<Department | null>(null);
  const [selectedAssignIds, setSelectedAssignIds] = useState<string[]>([]);
  const [assigning, setAssigning] = useState(false);

  const [deletingDept, setDeletingDept] = useState<Department | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const deptRes = await apiRequest<{ departments: Department[] }>('/departments');
      setDepartments(deptRes.departments);
      if (deptRes.departments.length > 0) {
        setSelectedDeptId((prev) =>
          prev && deptRes.departments.some((d) => d._id === prev) ? prev : deptRes.departments[0]._id
        );
      }

      if (isAdmin) {
        const empRes = await apiRequest<{ employees: Employee[] }>('/employees?limit=100');
        setAllEmployees(empRes.employees);
      }
    } catch (err) {
      showToast('Failed to load departments', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openAddModal() {
    setEditingDept(null);
    setForm({
      name: '',
      code: '',
      description: '',
      location: 'New York HQ',
      budget: 250000,
      managerId: '',
    });
    setModalOpen(true);
  }

  function openEditModal(dept: Department) {
    setEditingDept(dept);
    setForm({
      name: dept.name,
      code: dept.code,
      description: dept.description || '',
      location: dept.location || '',
      budget: dept.budget || 0,
      managerId: dept.managerId?._id || '',
    });
    setModalOpen(true);
  }

  async function handleSaveDepartment(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim() || !form.code.trim()) {
      showToast('Validation error', 'error', 'Department name and code are required.');
      return;
    }

    setSaving(true);
    try {
      if (editingDept) {
        await apiRequest(`/departments/${editingDept._id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        showToast('Department updated', 'success', form.name);
      } else {
        await apiRequest('/departments', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        showToast('Department created', 'success', form.name);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast('Failed to save department', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteDepartment() {
    if (!deletingDept) return;
    setDeleting(true);
    try {
      await apiRequest(`/departments/${deletingDept._id}`, { method: 'DELETE' });
      showToast('Department deleted', 'success', deletingDept.name);
      setDeletingDept(null);
      await loadData();
    } catch (err) {
      showToast('Cannot delete department', 'error', err instanceof Error ? err.message : undefined);
      setDeletingDept(null);
    } finally {
      setDeleting(false);
    }
  }

  function openAssignModal(dept: Department) {
    setAssignModalDept(dept);
    setSelectedAssignIds([]);
  }

  async function handleAssignEmployees(e: React.FormEvent) {
    e.preventDefault();
    if (!assignModalDept || selectedAssignIds.length === 0) return;
    setAssigning(true);
    try {
      await apiRequest(`/departments/${assignModalDept._id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ employeeIds: selectedAssignIds }),
      });
      showToast('Employees assigned', 'success', `Assigned ${selectedAssignIds.length} employee(s) to ${assignModalDept.name}`);
      setAssignModalDept(null);
      await loadData();
    } catch (err) {
      showToast('Assignment failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setAssigning(false);
    }
  }

  const activeDept = departments.find((d) => d._id === selectedDeptId) || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Department Management</h1>
          <p className="mt-1 text-sm text-slate-600">
            Organize operating units, assign leadership, manage budgets, and view department rosters.
          </p>
        </div>
        {isAdmin ? (
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Add Department
          </button>
        ) : null}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : departments.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
          <Building2 className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-900">No departments configured</p>
          <p className="mt-1 text-xs text-slate-500">Create your first department to organize employees.</p>
          {isAdmin ? (
            <button
              type="button"
              onClick={openAddModal}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Department
            </button>
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Department Cards List */}
          <div className="lg:col-span-5 space-y-3">
            {departments.map((dept) => {
              const isSelected = dept._id === selectedDeptId;
              return (
                <div
                  key={dept._id}
                  onClick={() => setSelectedDeptId(dept._id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setSelectedDeptId(dept._id);
                  }}
                  className={`cursor-pointer rounded-xl border p-5 transition-colors ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="font-display text-base font-semibold text-slate-900">{dept.name}</h2>
                        <span className="font-mono text-xs text-slate-500">· {dept.code}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                        {dept.description || 'No description provided.'}
                      </p>
                    </div>
                    {isAdmin ? (
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => openEditModal(dept)}
                          title="Edit Department"
                          className="rounded p-1.5 text-slate-400 hover:bg-white hover:text-blue-600"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingDept(dept)}
                          title="Delete Department"
                          className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Users className="h-3.5 w-3.5 text-blue-600" />
                      <strong className="text-slate-900">{dept.employeeCount ?? 0}</strong> employees
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      {dept.location}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Department-Wise Employee Roster */}
          <div className="lg:col-span-7">
            {activeDept ? (
              <div className="rounded-xl border border-slate-200 bg-white">
                <div className="flex flex-col justify-between gap-4 border-b border-slate-200 p-6 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-slate-900">{activeDept.name}</h2>
                      <span className="font-mono text-xs text-slate-500">({activeDept.code})</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Lead: {activeDept.managerId?.fullName || 'Unassigned'} · Annual Budget:{' '}
                      <span className="font-mono text-slate-700 tabular-nums">
                        {formatCurrency(activeDept.budget || 0)}
                      </span>
                    </p>
                  </div>
                  {isAdmin ? (
                    <button
                      type="button"
                      onClick={() => openAssignModal(activeDept)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 whitespace-nowrap shrink-0"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      Assign Employees
                    </button>
                  ) : null}
                </div>

                <div className="divide-y divide-slate-100">
                  {!activeDept.employees || activeDept.employees.length === 0 ? (
                    <div className="p-10 text-center text-sm text-slate-500">
                      No employees are currently assigned to {activeDept.name}.
                    </div>
                  ) : (
                    activeDept.employees.map((emp) => (
                      <div key={emp._id} className="flex items-center justify-between gap-4 px-6 py-3.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar src={emp.photoUrl} name={emp.fullName} size="md" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-900">{emp.fullName}</p>
                            <p className="truncate text-xs text-slate-500">
                              {emp.designation} · <span className="font-mono">{emp.employeeCode}</span>
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="hidden sm:inline text-xs text-slate-500">{emp.workLocation}</span>
                          <StatusBadge status={emp.status} />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Add / Edit Department Modal */}
      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {editingDept ? 'Edit Department' : 'Add Department'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveDepartment} className="p-6 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Department Name *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Data Science"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Code *</label>
                  <input
                    type="text"
                    required
                    maxLength={10}
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                    placeholder="DATA"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm uppercase"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Office Location</label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Annual Budget ($)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.budget}
                    onChange={(e) => setForm({ ...form, budget: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Department Manager</label>
                <select
                  value={form.managerId}
                  onChange={(e) => setForm({ ...form, managerId: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Unassigned</option>
                  {allEmployees.map((emp) => (
                    <option key={emp._id} value={emp._id}>
                      {emp.fullName} ({emp.employeeCode})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingDept ? 'Update Department' : 'Create Department'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Assign Employees Modal */}
      {assignModalDept ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Assign Employees to {assignModalDept.name}
                </h2>
                <p className="text-xs text-slate-500">Select employees to transfer into this department.</p>
              </div>
              <button
                type="button"
                onClick={() => setAssignModalDept(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAssignEmployees} className="p-6 space-y-4">
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200">
                {allEmployees.map((emp) => {
                  const currentDeptId =
                    typeof emp.departmentId === 'object' ? emp.departmentId._id : emp.departmentId;
                  const alreadyInDept = currentDeptId === assignModalDept._id;
                  const checked = selectedAssignIds.includes(emp._id);

                  return (
                    <label
                      key={emp._id}
                      className={`flex items-center justify-between gap-3 px-4 py-2.5 text-sm ${
                        alreadyInDept ? 'bg-slate-50 opacity-60' : 'cursor-pointer hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          disabled={alreadyInDept}
                          checked={alreadyInDept || checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedAssignIds((prev) => [...prev, emp._id]);
                            } else {
                              setSelectedAssignIds((prev) => prev.filter((id) => id !== emp._id));
                            }
                          }}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                        <div>
                          <p className="font-medium text-slate-900">{emp.fullName}</p>
                          <p className="text-xs text-slate-500">
                            {emp.employeeCode} ·{' '}
                            {typeof emp.departmentId === 'object' ? emp.departmentId.name : 'Unassigned'}
                          </p>
                        </div>
                      </div>
                      {alreadyInDept ? <span className="text-xs text-slate-400">Assigned</span> : null}
                    </label>
                  );
                })}
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setAssignModalDept(null)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={assigning || selectedAssignIds.length === 0}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {assigning ? 'Assigning...' : `Assign (${selectedAssignIds.length})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(deletingDept)}
        title="Delete Department"
        message={`Delete "${deletingDept?.name}" (${deletingDept?.code})? Departments with assigned employees cannot be deleted until members are reassigned.`}
        confirmLabel="Delete Department"
        destructive
        loading={deleting}
        onCancel={() => setDeletingDept(null)}
        onConfirm={handleDeleteDepartment}
      />
    </div>
  );
}
