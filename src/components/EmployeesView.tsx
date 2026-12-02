import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Building2,
  Camera,
  Edit3,
  Eye,
  Mail,
  MapPin,
  Phone,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { apiRequest, uploadEmployeePhoto } from '../lib/api';
import { formatCurrency } from '../lib/exportUtils';
import type { AuthUser, Department, Employee, UserRole } from '../types';
import { Avatar } from './ui/Avatar';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { Pagination } from './ui/Pagination';
import { StatusBadge } from './ui/StatusBadge';
import { useToast } from './ui/Toast';

interface EmployeesViewProps {
  user: AuthUser;
}

interface EmployeeFormState {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  country: string;
  dateOfBirth: string;
  gender: 'Female' | 'Male' | 'Non-Binary' | 'Prefer not to say';
  emergencyContactName: string;
  emergencyContactPhone: string;
  departmentId: string;
  designation: string;
  employmentType: 'Full-Time' | 'Part-Time' | 'Contract';
  joiningDate: string;
  status: 'Active' | 'Inactive';
  workLocation: string;
  role: UserRole;
  basic: number;
  allowances: number;
  deductions: number;
  defaultBonus: number;
  annualLeave: number;
  sickLeave: number;
  personalLeave: number;
  createPortalAccount: boolean;
  portalPassword: string;
}

const DEFAULT_FORM: EmployeeFormState = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  country: 'United States',
  dateOfBirth: '',
  gender: 'Prefer not to say',
  emergencyContactName: '',
  emergencyContactPhone: '',
  departmentId: '',
  designation: '',
  employmentType: 'Full-Time',
  joiningDate: new Date().toISOString().slice(0, 10),
  status: 'Active',
  workLocation: 'New York HQ',
  role: 'employee',
  basic: 7500,
  allowances: 800,
  deductions: 900,
  defaultBonus: 300,
  annualLeave: 18,
  sickLeave: 10,
  personalLeave: 5,
  createPortalAccount: false,
  portalPassword: '',
};

export function EmployeesView({ user }: EmployeesViewProps) {
  const { showToast } = useToast();
  const isAdmin = user.role === 'super_admin' || user.role === 'hr_admin';

  // Admin state
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const pageSize = 8;

  // Modals & selected employee
  const [formOpen, setFormOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [form, setForm] = useState<EmployeeFormState>(DEFAULT_FORM);
  const [pendingPhotoFile, setPendingPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const [viewingEmployee, setViewingEmployee] = useState<Employee | null>(null);
  const [deletingEmployee, setDeletingEmployee] = useState<Employee | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Employee self-service state
  const [myProfile, setMyProfile] = useState<Employee | null>(null);
  const [directory, setDirectory] = useState<Employee[]>([]);
  const [empTab, setEmpTab] = useState<'profile' | 'directory'>('profile');
  const [editingMyContact, setEditingMyContact] = useState(false);
  const [myContactForm, setMyContactForm] = useState({
    phone: '',
    address: '',
    city: '',
    country: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
  });
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const loadDepartments = useCallback(async () => {
    try {
      const res = await apiRequest<{ departments: Department[] }>('/departments');
      setDepartments(res.departments);
    } catch {
      // handled in main loader
    }
  }, []);

  const loadAdminEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: String(pageSize),
        sortBy,
        sortDir,
      });
      if (search.trim()) qs.set('search', search.trim());
      if (deptFilter) qs.set('departmentId', deptFilter);
      if (statusFilter) qs.set('status', statusFilter);

      const res = await apiRequest<{
        employees: Employee[];
        pagination: { total: number; page: number; totalPages: number };
      }>(`/employees?${qs.toString()}`);

      setEmployees(res.employees);
      setTotalItems(res.pagination.total);
      setTotalPages(res.pagination.totalPages);
    } catch (err) {
      showToast('Failed to load employees', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [deptFilter, page, search, showToast, sortBy, sortDir, statusFilter]);

  const loadSelfProfileAndDirectory = useCallback(async () => {
    setLoading(true);
    try {
      const [meRes, dirRes] = await Promise.all([
        apiRequest<{ employee: Employee }>('/employees/me').catch(() => ({ employee: null })),
        apiRequest<{ employees: Employee[] }>('/directory'),
      ]);
      if (meRes.employee) {
        setMyProfile(meRes.employee);
        setMyContactForm({
          phone: meRes.employee.phone || '',
          address: meRes.employee.address || '',
          city: meRes.employee.city || '',
          country: meRes.employee.country || '',
          emergencyContactName: meRes.employee.emergencyContactName || '',
          emergencyContactPhone: meRes.employee.emergencyContactPhone || '',
        });
      }
      setDirectory(dirRes.employees);
    } catch (err) {
      showToast('Failed to load profile', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (isAdmin) {
      loadDepartments();
      loadAdminEmployees();
    } else {
      loadSelfProfileAndDirectory();
    }
  }, [isAdmin, loadAdminEmployees, loadDepartments, loadSelfProfileAndDirectory]);

  function openAddModal() {
    setEditingEmployee(null);
    setPendingPhotoFile(null);
    setPhotoPreviewUrl('');
    setForm({
      ...DEFAULT_FORM,
      departmentId: departments[0]?._id || '',
    });
    setFormOpen(true);
  }

  function openEditModal(emp: Employee) {
    setEditingEmployee(emp);
    setPendingPhotoFile(null);
    setPhotoPreviewUrl(emp.photoUrl || '');
    setForm({
      firstName: emp.firstName,
      lastName: emp.lastName,
      email: emp.email,
      phone: emp.phone || '',
      address: emp.address || '',
      city: emp.city || '',
      country: emp.country || 'United States',
      dateOfBirth: emp.dateOfBirth || '',
      gender: emp.gender || 'Prefer not to say',
      emergencyContactName: emp.emergencyContactName || '',
      emergencyContactPhone: emp.emergencyContactPhone || '',
      departmentId: typeof emp.departmentId === 'object' ? emp.departmentId._id : emp.departmentId,
      designation: emp.designation,
      employmentType: emp.employmentType || 'Full-Time',
      joiningDate: emp.joiningDate ? emp.joiningDate.slice(0, 10) : new Date().toISOString().slice(0, 10),
      status: emp.status,
      workLocation: emp.workLocation || '',
      role: emp.role || 'employee',
      basic: emp.salary?.basic ?? 0,
      allowances: emp.salary?.allowances ?? 0,
      deductions: emp.salary?.deductions ?? 0,
      defaultBonus: emp.salary?.defaultBonus ?? 0,
      annualLeave: emp.leaveBalances?.annual ?? 18,
      sickLeave: emp.leaveBalances?.sick ?? 10,
      personalLeave: emp.leaveBalances?.personal ?? 5,
      createPortalAccount: false,
      portalPassword: '',
    });
    setFormOpen(true);
  }

  async function handleSaveEmployee(e: React.FormEvent) {
    e.preventDefault();
    if (!form.firstName.trim() || !form.lastName.trim() || !form.email.trim() || !form.departmentId || !form.designation.trim()) {
      showToast('Validation error', 'error', 'Please fill in all required fields.');
      return;
    }
    if (!editingEmployee && form.createPortalAccount && form.portalPassword.length < 8) {
      showToast('Validation error', 'error', 'Portal password must be at least 8 characters.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        country: form.country.trim(),
        dateOfBirth: form.dateOfBirth,
        gender: form.gender,
        emergencyContactName: form.emergencyContactName.trim(),
        emergencyContactPhone: form.emergencyContactPhone.trim(),
        departmentId: form.departmentId,
        designation: form.designation.trim(),
        employmentType: form.employmentType,
        joiningDate: form.joiningDate,
        status: form.status,
        workLocation: form.workLocation.trim(),
        role: form.role,
        salary: {
          basic: Number(form.basic) || 0,
          allowances: Number(form.allowances) || 0,
          deductions: Number(form.deductions) || 0,
          defaultBonus: Number(form.defaultBonus) || 0,
        },
        leaveBalances: {
          annual: Number(form.annualLeave) || 0,
          sick: Number(form.sickLeave) || 0,
          personal: Number(form.personalLeave) || 0,
        },
        createPortalAccount: form.createPortalAccount,
        portalPassword: form.portalPassword,
      };

      let savedEmp: Employee;
      if (editingEmployee) {
        const res = await apiRequest<{ employee: Employee }>(`/employees/${editingEmployee._id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        savedEmp = res.employee;
      } else {
        const res = await apiRequest<{ employee: Employee }>('/employees', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        savedEmp = res.employee;
      }

      if (pendingPhotoFile) {
        await uploadEmployeePhoto(savedEmp._id, pendingPhotoFile);
      }

      showToast(
        editingEmployee ? 'Employee updated' : 'Employee created',
        'success',
        `${savedEmp.fullName} (${savedEmp.employeeCode})`
      );
      setFormOpen(false);
      await loadAdminEmployees();
    } catch (err) {
      showToast('Failed to save employee', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingEmployee) return;
    setDeleting(true);
    try {
      await apiRequest(`/employees/${deletingEmployee._id}`, { method: 'DELETE' });
      showToast('Employee deleted', 'success', `${deletingEmployee.fullName} has been removed.`);
      setDeletingEmployee(null);
      await loadAdminEmployees();
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setDeleting(false);
    }
  }

  async function handleQuickPhotoUpload(empId: string, file: File) {
    try {
      const { photoUrl } = await uploadEmployeePhoto(empId, file);
      showToast('Photo uploaded', 'success');
      if (viewingEmployee && viewingEmployee._id === empId) {
        setViewingEmployee({ ...viewingEmployee, photoUrl });
      }
      if (myProfile && myProfile._id === empId) {
        setMyProfile({ ...myProfile, photoUrl });
      }
      if (isAdmin) {
        await loadAdminEmployees();
      }
    } catch (err) {
      showToast('Photo upload failed', 'error', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleSaveMyContact(e: React.FormEvent) {
    e.preventDefault();
    if (!myProfile) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ employee: Employee }>(`/employees/${myProfile._id}`, {
        method: 'PUT',
        body: JSON.stringify(myContactForm),
      });
      setMyProfile(res.employee);
      setEditingMyContact(false);
      showToast('Contact information updated', 'success');
    } catch (err) {
      showToast('Update failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  function toggleSort(field: string) {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir('asc');
    }
    setPage(1);
  }

  // ---------------- EMPLOYEE SELF-SERVICE VIEW ----------------
  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Profile &amp; Team Directory</h1>
            <p className="mt-1 text-sm text-slate-600">
              View your employment details, update emergency contact information, and browse colleagues.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setEmpTab('profile')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                empTab === 'profile' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              My Profile
            </button>
            <button
              type="button"
              onClick={() => setEmpTab('directory')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                empTab === 'directory' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Team Directory ({directory.length})
            </button>
          </div>
        </div>

        {loading ? (
          <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
        ) : empTab === 'profile' ? (
          myProfile ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <div className="flex flex-col items-center text-center">
                  <div className="relative">
                    <Avatar src={myProfile.photoUrl} name={myProfile.fullName} size="xl" />
                    <label
                      className="absolute -bottom-1 -right-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50"
                      title="Upload profile photo"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleQuickPhotoUpload(myProfile._id, f);
                        }}
                      />
                    </label>
                  </div>
                  <h2 className="mt-4 font-display text-lg font-bold text-slate-900">{myProfile.fullName}</h2>
                  <p className="text-sm text-slate-600">{myProfile.designation}</p>
                  <p className="mt-1 font-mono text-xs text-slate-500">{myProfile.employeeCode}</p>
                  <div className="mt-3">
                    <StatusBadge status={myProfile.status} />
                  </div>
                </div>

                <div className="mt-6 space-y-3 border-t border-slate-100 pt-5 text-xs">
                  <div className="flex items-center gap-2.5 text-slate-600">
                    <Mail className="h-4 w-4 text-slate-400 shrink-0" />
                    <span className="truncate">{myProfile.email}</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-slate-600">
                    <Building2 className="h-4 w-4 text-slate-400 shrink-0" />
                    <span>
                      {typeof myProfile.departmentId === 'object' ? myProfile.departmentId.name : 'General'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 text-slate-600">
                    <MapPin className="h-4 w-4 text-slate-400 shrink-0" />
                    <span>{myProfile.workLocation}</span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-2 space-y-6">
                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      Personal &amp; Contact Information
                    </h3>
                    <button
                      type="button"
                      onClick={() => setEditingMyContact((v) => !v)}
                      className="text-xs font-medium text-blue-600 hover:underline"
                    >
                      {editingMyContact ? 'Cancel' : 'Edit Contact Info'}
                    </button>
                  </div>

                  {editingMyContact ? (
                    <form onSubmit={handleSaveMyContact} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                        <input
                          type="text"
                          value={myContactForm.phone}
                          onChange={(e) => setMyContactForm({ ...myContactForm, phone: e.target.value })}
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                        <input
                          type="text"
                          value={myContactForm.address}
                          onChange={(e) => setMyContactForm({ ...myContactForm, address: e.target.value })}
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
                        <input
                          type="text"
                          value={myContactForm.city}
                          onChange={(e) => setMyContactForm({ ...myContactForm, city: e.target.value })}
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Country</label>
                        <input
                          type="text"
                          value={myContactForm.country}
                          onChange={(e) => setMyContactForm({ ...myContactForm, country: e.target.value })}
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Emergency Contact Name</label>
                        <input
                          type="text"
                          value={myContactForm.emergencyContactName}
                          onChange={(e) =>
                            setMyContactForm({ ...myContactForm, emergencyContactName: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Emergency Contact Phone</label>
                        <input
                          type="text"
                          value={myContactForm.emergencyContactPhone}
                          onChange={(e) =>
                            setMyContactForm({ ...myContactForm, emergencyContactPhone: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                        />
                      </div>
                      <div className="sm:col-span-2 flex justify-end">
                        <button
                          type="submit"
                          disabled={saving}
                          className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                        >
                          {saving ? 'Saving...' : 'Save Contact Details'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-xs text-slate-500">Phone</dt>
                        <dd className="mt-0.5 font-medium text-slate-900">{myProfile.phone || '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Joining Date</dt>
                        <dd className="mt-0.5 font-medium text-slate-900 tabular-nums">
                          {new Date(myProfile.joiningDate).toLocaleDateString('en-US')}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Address</dt>
                        <dd className="mt-0.5 font-medium text-slate-900">
                          {[myProfile.address, myProfile.city, myProfile.country].filter(Boolean).join(', ') || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Emergency Contact</dt>
                        <dd className="mt-0.5 font-medium text-slate-900">
                          {myProfile.emergencyContactName
                            ? `${myProfile.emergencyContactName} (${myProfile.emergencyContactPhone || '—'})`
                            : '—'}
                        </dd>
                      </div>
                    </dl>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <h3 className="font-display text-base font-semibold text-slate-900">Compensation Summary</h3>
                  <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <div>
                      <dt className="text-xs text-slate-500">Basic Salary</dt>
                      <dd className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                        {formatCurrency(myProfile.salary?.basic || 0)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Allowances</dt>
                      <dd className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                        {formatCurrency(myProfile.salary?.allowances || 0)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Deductions</dt>
                      <dd className="mt-1 font-mono text-base font-semibold text-red-600 tabular-nums">
                        -{formatCurrency(myProfile.salary?.deductions || 0)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Employment Type</dt>
                      <dd className="mt-1 text-sm font-semibold text-slate-900">{myProfile.employmentType}</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              No employee record is linked to your account yet. Contact HR to link your profile.
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {directory.map((colleague) => (
              <div key={colleague._id} className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-center gap-3.5">
                  <Avatar src={colleague.photoUrl} name={colleague.fullName} size="lg" />
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-slate-900">{colleague.fullName}</h3>
                    <p className="truncate text-xs text-slate-600">{colleague.designation}</p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {typeof colleague.departmentId === 'object' ? colleague.departmentId.name : ''} ·{' '}
                      <span className="font-mono">{colleague.employeeCode}</span>
                    </p>
                  </div>
                </div>
                <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <p className="flex items-center gap-2 truncate">
                    <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{colleague.email}</span>
                  </p>
                  <p className="flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>{colleague.workLocation}</span>
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ---------------- ADMIN EMPLOYEES MANAGEMENT VIEW ----------------
  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Employee Management</h1>
          <p className="mt-1 text-sm text-slate-600">
            Maintain workforce records, salary structures, department assignments, and profile photos.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          <UserPlus className="h-4 w-4" />
          Add New Employee
        </button>
      </div>

      {/* Filters Toolbar */}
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
            placeholder="Search by name, employee ID, email, or designation..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by department"
            value={deptFilter}
            onChange={(e) => {
              setDeptFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d._id} value={d._id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('employeeCode')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Employee ID
                    <ArrowUpDown className="h-3.5 w-3.5" />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('fullName')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Employee
                    <ArrowUpDown className="h-3.5 w-3.5" />
                  </button>
                </th>
                <th className="px-4 py-3">Department &amp; Role</th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('joiningDate')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Joining Date
                    <ArrowUpDown className="h-3.5 w-3.5" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('basicSalary')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Basic Salary
                    <ArrowUpDown className="h-3.5 w-3.5" />
                  </button>
                </th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={7} className="px-4 py-4">
                      <div className="h-5 rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : employees.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center">
                    <p className="text-sm font-medium text-slate-900">No employees match your criteria</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Try adjusting your search query or add a new employee record.
                    </p>
                    <button
                      type="button"
                      onClick={openAddModal}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Employee
                    </button>
                  </td>
                </tr>
              ) : (
                employees.map((emp) => (
                  <tr key={emp._id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-700 tabular-nums whitespace-nowrap">
                      {emp.employeeCode}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar src={emp.photoUrl} name={emp.fullName} size="md" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">{emp.fullName}</p>
                          <p className="truncate text-xs text-slate-500">{emp.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-sm text-slate-900">
                        {typeof emp.departmentId === 'object' ? emp.departmentId.name : '—'}
                      </p>
                      <p className="text-xs text-slate-500">{emp.designation}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {new Date(emp.joiningDate).toLocaleDateString('en-US', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-medium text-slate-900 tabular-nums whitespace-nowrap">
                      {formatCurrency(emp.salary?.basic || 0)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={emp.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingEmployee(emp)}
                          title="View Profile"
                          aria-label={`View profile for ${emp.fullName}`}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(emp)}
                          title="Edit Employee"
                          aria-label={`Edit ${emp.fullName}`}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingEmployee(emp)}
                          title="Delete Employee"
                          aria-label={`Delete ${emp.fullName}`}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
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
          totalPages={totalPages}
          totalItems={totalItems}
          pageSize={pageSize}
          onPageChange={setPage}
        />
      </div>

      {/* Add / Edit Employee Modal */}
      {formOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 overflow-y-auto">
          <div className="my-8 w-full max-w-3xl rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {editingEmployee ? `Edit Employee · ${editingEmployee.employeeCode}` : 'Add New Employee'}
                </h2>
                <p className="text-xs text-slate-500">
                  {editingEmployee
                    ? 'Update personal, job, department, and salary information.'
                    : 'An official Employee ID (EMP-XXXX) will be generated automatically.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEmployee} className="max-h-[78vh] overflow-y-auto p-6 space-y-6">
              {/* Photo Upload Row */}
              <div className="flex items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <Avatar
                  src={photoPreviewUrl}
                  name={`${form.firstName} ${form.lastName}`.trim() || 'New Employee'}
                  size="xl"
                />
                <div className="flex-1">
                  <p className="text-sm font-medium text-slate-900">Employee Photo</p>
                  <p className="text-xs text-slate-500">JPEG, PNG, or WebP up to 2MB.</p>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setPendingPhotoFile(f);
                        setPhotoPreviewUrl(URL.createObjectURL(f));
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {photoPreviewUrl ? 'Change Photo' : 'Upload Photo'}
                  </button>
                </div>
              </div>

              {/* Personal & Contact Info */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                  Personal &amp; Contact Information
                </h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">First Name *</label>
                    <input
                      type="text"
                      required
                      value={form.firstName}
                      onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Last Name *</label>
                    <input
                      type="text"
                      required
                      value={form.lastName}
                      onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Work Email *</label>
                    <input
                      type="email"
                      required
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number</label>
                    <input
                      type="text"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Date of Birth</label>
                    <input
                      type="date"
                      value={form.dateOfBirth}
                      onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Gender</label>
                    <select
                      value={form.gender}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          gender: e.target.value as EmployeeFormState['gender'],
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                    >
                      <option value="Prefer not to say">Prefer not to say</option>
                      <option value="Female">Female</option>
                      <option value="Male">Male</option>
                      <option value="Non-Binary">Non-Binary</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Street Address</label>
                    <input
                      type="text"
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
                    <input
                      type="text"
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Country</label>
                    <input
                      type="text"
                      value={form.country}
                      onChange={(e) => setForm({ ...form, country: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Emergency Contact Name</label>
                    <input
                      type="text"
                      value={form.emergencyContactName}
                      onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Emergency Contact Phone</label>
                    <input
                      type="text"
                      value={form.emergencyContactPhone}
                      onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Job & Department Info */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                  Job &amp; Department Details
                </h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Department *</label>
                    <select
                      required
                      value={form.departmentId}
                      onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                    >
                      <option value="">Select department...</option>
                      {departments.map((d) => (
                        <option key={d._id} value={d._id}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Designation *</label>
                    <input
                      type="text"
                      required
                      value={form.designation}
                      onChange={(e) => setForm({ ...form, designation: e.target.value })}
                      placeholder="e.g. Senior Software Engineer"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Joining Date *</label>
                    <input
                      type="date"
                      required
                      value={form.joiningDate}
                      onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Employment Type</label>
                    <select
                      value={form.employmentType}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          employmentType: e.target.value as EmployeeFormState['employmentType'],
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                    >
                      <option value="Full-Time">Full-Time</option>
                      <option value="Part-Time">Part-Time</option>
                      <option value="Contract">Contract</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Work Location</label>
                    <input
                      type="text"
                      value={form.workLocation}
                      onChange={(e) => setForm({ ...form, workLocation: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Employee Status</label>
                    <select
                      value={form.status}
                      onChange={(e) =>
                        setForm({ ...form, status: e.target.value as 'Active' | 'Inactive' })
                      }
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                  {user.role === 'super_admin' ? (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">System Role</label>
                      <select
                        value={form.role}
                        onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                      >
                        <option value="employee">Employee</option>
                        <option value="hr_admin">HR Admin</option>
                        <option value="super_admin">Super Admin</option>
                      </select>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Salary & Leave Configuration */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                  Monthly Salary &amp; Leave Allocation
                </h3>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Basic Salary ($)</label>
                    <input
                      type="number"
                      min={0}
                      value={form.basic}
                      onChange={(e) => setForm({ ...form, basic: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Allowances ($)</label>
                    <input
                      type="number"
                      min={0}
                      value={form.allowances}
                      onChange={(e) => setForm({ ...form, allowances: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Deductions ($)</label>
                    <input
                      type="number"
                      min={0}
                      value={form.deductions}
                      onChange={(e) => setForm({ ...form, deductions: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Default Bonus ($)</label>
                    <input
                      type="number"
                      min={0}
                      value={form.defaultBonus}
                      onChange={(e) => setForm({ ...form, defaultBonus: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Annual Leave (d)</label>
                    <input
                      type="number"
                      min={0}
                      value={form.annualLeave}
                      onChange={(e) => setForm({ ...form, annualLeave: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Sick Leave (d)</label>
                    <input
                      type="number"
                      min={0}
                      value={form.sickLeave}
                      onChange={(e) => setForm({ ...form, sickLeave: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Personal Leave (d)</label>
                    <input
                      type="number"
                      min={0}
                      value={form.personalLeave}
                      onChange={(e) => setForm({ ...form, personalLeave: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                </div>
              </div>

              {!editingEmployee ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.createPortalAccount}
                      onChange={(e) => setForm({ ...form, createPortalAccount: e.target.checked })}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                    <span className="text-sm font-medium text-slate-900">
                      Create employee portal login account
                    </span>
                  </label>
                  {form.createPortalAccount ? (
                    <div className="mt-3">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Initial Portal Password (min. 8 characters)
                      </label>
                      <input
                        type="password"
                        minLength={8}
                        required
                        value={form.portalPassword}
                        onChange={(e) => setForm({ ...form, portalPassword: e.target.value })}
                        placeholder="Enter password for this employee"
                        className="w-full max-w-sm rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingEmployee ? 'Update Employee' : 'Create Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* View Employee Profile Modal */}
      {viewingEmployee ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 overflow-y-auto">
          <div className="my-8 w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-lg font-bold text-slate-900">Employee Profile</h2>
              <button
                type="button"
                onClick={() => setViewingEmployee(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-6">
                <div className="flex items-center gap-4">
                  <div className="relative">
                    <Avatar src={viewingEmployee.photoUrl} name={viewingEmployee.fullName} size="xl" />
                    <label
                      className="absolute -bottom-1 -right-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50"
                      title="Upload photo"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleQuickPhotoUpload(viewingEmployee._id, f);
                        }}
                      />
                    </label>
                  </div>
                  <div>
                    <h3 className="font-display text-xl font-bold text-slate-900">{viewingEmployee.fullName}</h3>
                    <p className="text-sm text-slate-600">{viewingEmployee.designation}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      <span className="font-mono">{viewingEmployee.employeeCode}</span> ·{' '}
                      {typeof viewingEmployee.departmentId === 'object' ? viewingEmployee.departmentId.name : '—'} ·{' '}
                      {viewingEmployee.employmentType}
                    </p>
                  </div>
                </div>
                <StatusBadge status={viewingEmployee.status} />
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 text-sm">
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Contact</h4>
                  <p className="flex items-center gap-2 text-slate-700">
                    <Mail className="h-4 w-4 text-slate-400" />
                    {viewingEmployee.email}
                  </p>
                  <p className="flex items-center gap-2 text-slate-700">
                    <Phone className="h-4 w-4 text-slate-400" />
                    {viewingEmployee.phone || 'Not provided'}
                  </p>
                  <p className="flex items-center gap-2 text-slate-700">
                    <MapPin className="h-4 w-4 text-slate-400" />
                    {[viewingEmployee.address, viewingEmployee.city, viewingEmployee.country]
                      .filter(Boolean)
                      .join(', ') || viewingEmployee.workLocation}
                  </p>
                </div>

                <div className="space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Employment</h4>
                  <p className="text-slate-700">
                    Joining Date:{' '}
                    <span className="font-medium tabular-nums">
                      {new Date(viewingEmployee.joiningDate).toLocaleDateString('en-US')}
                    </span>
                  </p>
                  <p className="text-slate-700">
                    Work Location: <span className="font-medium">{viewingEmployee.workLocation}</span>
                  </p>
                  <p className="text-slate-700">
                    Emergency Contact:{' '}
                    <span className="font-medium">
                      {viewingEmployee.emergencyContactName
                        ? `${viewingEmployee.emergencyContactName} (${viewingEmployee.emergencyContactPhone})`
                        : 'Not provided'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                  Salary &amp; Leave Balances
                </h4>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 text-sm">
                  <div>
                    <span className="text-xs text-slate-500">Basic</span>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(viewingEmployee.salary?.basic || 0)}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Allowances</span>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(viewingEmployee.salary?.allowances || 0)}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Deductions</span>
                    <p className="font-mono font-semibold text-red-600 tabular-nums">
                      -{formatCurrency(viewingEmployee.salary?.deductions || 0)}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Leave Balance</span>
                    <p className="font-mono font-semibold text-blue-700 tabular-nums">
                      {viewingEmployee.leaveBalances?.annual ?? 0}A / {viewingEmployee.leaveBalances?.sick ?? 0}S /{' '}
                      {viewingEmployee.leaveBalances?.personal ?? 0}P
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const emp = viewingEmployee;
                    setViewingEmployee(null);
                    openEditModal(emp);
                  }}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  Edit Details
                </button>
                <button
                  type="button"
                  onClick={() => setViewingEmployee(null)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(deletingEmployee)}
        title="Delete Employee Record"
        message={`Are you sure you want to permanently remove ${deletingEmployee?.fullName} (${deletingEmployee?.employeeCode})? This will also delete their attendance, leave, and payroll history.`}
        confirmLabel="Delete Employee"
        destructive
        loading={deleting}
        onCancel={() => setDeletingEmployee(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
