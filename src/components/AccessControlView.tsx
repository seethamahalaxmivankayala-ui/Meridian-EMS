import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Plus, Shield, Trash2, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { AuthUser, Employee, UserAccount, UserRole } from '../types';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { StatusBadge } from './ui/StatusBadge';
import { useToast } from './ui/Toast';

interface AccessControlViewProps {
  currentUser: AuthUser;
}

const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  hr_admin: 'HR Admin',
  employee: 'Employee',
};

export function AccessControlView({ currentUser }: AccessControlViewProps) {
  const { showToast } = useToast();
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'employee' as UserRole,
    employeeId: '',
  });
  const [saving, setSaving] = useState(false);

  const [resetUser, setResetUser] = useState<UserAccount | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [deletingUser, setDeletingUser] = useState<UserAccount | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const [userRes, empRes] = await Promise.all([
        apiRequest<{ users: UserAccount[] }>('/users'),
        apiRequest<{ employees: Employee[] }>('/employees?limit=100'),
      ]);
      setUsers(userRes.users);
      setEmployees(empRes.employees);
    } catch (err) {
      showToast('Failed to load user accounts', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    if (form.password.length < 8) {
      showToast('Validation error', 'error', 'Password must be at least 8 characters.');
      return;
    }
    setSaving(true);
    try {
      await apiRequest('/users', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      showToast('Portal account created', 'success', form.email);
      setCreateOpen(false);
      setForm({ name: '', email: '', password: '', role: 'employee', employeeId: '' });
      await loadUsers();
    } catch (err) {
      showToast('Failed to create account', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  async function handleRoleChange(userId: string, role: UserRole) {
    try {
      await apiRequest(`/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      showToast('Role updated', 'success');
      await loadUsers();
    } catch (err) {
      showToast('Update failed', 'error', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleToggleActive(u: UserAccount) {
    try {
      await apiRequest(`/users/${u._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      showToast(u.isActive ? 'Account deactivated' : 'Account activated', 'success');
      await loadUsers();
    } catch (err) {
      showToast('Status update failed', 'error', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetUser || newPassword.length < 8) {
      showToast('Validation error', 'error', 'Password must be at least 8 characters.');
      return;
    }
    try {
      await apiRequest(`/users/${resetUser._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ newPassword }),
      });
      showToast('Password reset successfully', 'success', resetUser.email);
      setResetUser(null);
      setNewPassword('');
    } catch (err) {
      showToast('Reset failed', 'error', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleDeleteUser() {
    if (!deletingUser) return;
    try {
      await apiRequest(`/users/${deletingUser._id}`, { method: 'DELETE' });
      showToast('User account deleted', 'success');
      setDeletingUser(null);
      await loadUsers();
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : undefined);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Access &amp; Role Management</h1>
          <p className="mt-1 text-sm text-slate-600">
            Provision portal credentials, assign Super Admin / HR Admin / Employee roles, and manage account status.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Provision Portal User
        </button>
      </div>

      {/* Role Summary */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-blue-600">
            <Shield className="h-4 w-4" />
            <h2 className="text-sm font-semibold text-slate-900">Super Admin</h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Full system access including employee lifecycle, payroll, reports, and portal role provisioning.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-blue-600">
            <Shield className="h-4 w-4" />
            <h2 className="text-sm font-semibold text-slate-900">HR Admin</h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Manage employees, departments, daily attendance, leave approvals, monthly payroll, and reports.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-blue-600">
            <Shield className="h-4 w-4" />
            <h2 className="text-sm font-semibold text-slate-900">Employee</h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            View personal profile, check in/out, view attendance and payslips, and submit leave requests.
          </p>
        </div>
      </div>

      {/* Users Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Linked Employee</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={5} className="px-4 py-4">
                      <div className="h-5 rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : (
                users.map((u) => (
                  <tr key={u._id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{u.name}</p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {u.employeeId
                        ? `${u.employeeId.fullName} (${u.employeeId.employeeCode})`
                        : 'Standalone Admin'}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Role for ${u.name}`}
                        value={u.role}
                        onChange={(e) => handleRoleChange(u._id, e.target.value as UserRole)}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                      >
                        {Object.entries(ROLE_LABELS).map(([val, label]) => (
                          <option key={val} value={val}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(u)}
                        className="hover:opacity-80"
                        title="Toggle active status"
                      >
                        <StatusBadge status={u.isActive ? 'Active' : 'Inactive'} />
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setNewPassword('');
                            setResetUser(u);
                          }}
                          title="Reset Password"
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                        >
                          <KeyRound className="h-4 w-4" />
                        </button>
                        {u._id !== currentUser.id ? (
                          <button
                            type="button"
                            onClick={() => setDeletingUser(u)}
                            title="Delete Account"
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
      </div>

      {/* Create Portal User Modal */}
      {createOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-lg font-bold text-slate-900">Provision Portal User</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Link to Employee (optional)
                </label>
                <select
                  value={form.employeeId}
                  onChange={(e) => {
                    const emp = employees.find((item) => item._id === e.target.value);
                    setForm({
                      ...form,
                      employeeId: e.target.value,
                      name: emp ? emp.fullName : form.name,
                      email: emp ? emp.email : form.email,
                      role: emp ? emp.role : form.role,
                    });
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Select employee to auto-fill...</option>
                  {employees.map((e) => (
                    <option key={e._id} value={e._id}>
                      {e.fullName} ({e.employeeCode})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email Address *</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Role *</label>
                <select
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="employee">Employee</option>
                  <option value="hr_admin">HR Admin</option>
                  <option value="super_admin">Super Admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Password (min. 8 characters) *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  {saving ? 'Creating...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Reset Password Modal */}
      {resetUser ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-base font-bold text-slate-900">Reset User Password</h2>
              <button
                type="button"
                onClick={() => setResetUser(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="p-6 space-y-4">
              <p className="text-xs text-slate-600">
                Set a new password for <strong className="text-slate-900">{resetUser.email}</strong>.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">New Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetUser(null)}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Update Password
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(deletingUser)}
        title="Delete Portal Account"
        message={`Revoke and delete portal login access for ${deletingUser?.name} (${deletingUser?.email})?`}
        confirmLabel="Delete Account"
        destructive
        onCancel={() => setDeletingUser(null)}
        onConfirm={handleDeleteUser}
      />
    </div>
  );
}
