export type UserRole = 'super_admin' | 'hr_admin' | 'employee';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  employeeId: string | null;
  avatarUrl: string;
}

export interface Department {
  _id: string;
  name: string;
  code: string;
  description: string;
  managerId: {
    _id: string;
    fullName: string;
    employeeCode: string;
    photoUrl?: string;
    designation?: string;
  } | null;
  budget: number;
  location: string;
  employeeCount?: number;
  activeCount?: number;
  employees?: Array<{
    _id: string;
    employeeCode: string;
    fullName: string;
    email: string;
    designation: string;
    status: 'Active' | 'Inactive';
    photoUrl?: string;
    workLocation?: string;
  }>;
}

export interface Employee {
  _id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  country: string;
  dateOfBirth: string;
  gender: 'Female' | 'Male' | 'Non-Binary' | 'Prefer not to say';
  emergencyContactName: string;
  emergencyContactPhone: string;
  photoUrl: string;
  departmentId: {
    _id: string;
    name: string;
    code: string;
    location?: string;
  } | string;
  designation: string;
  employmentType: 'Full-Time' | 'Part-Time' | 'Contract';
  joiningDate: string;
  status: 'Active' | 'Inactive';
  workLocation: string;
  role: UserRole;
  salary: {
    basic: number;
    allowances: number;
    deductions: number;
    defaultBonus: number;
    currency: string;
  };
  leaveBalances: {
    annual: number;
    sick: number;
    personal: number;
  };
}

export interface AttendanceRecord {
  _id: string;
  employeeId: {
    _id: string;
    employeeCode: string;
    fullName: string;
    designation: string;
    photoUrl?: string;
    departmentId?: { _id: string; name: string; code: string } | string;
  };
  date: string;
  checkIn: string;
  checkOut: string;
  status: 'Present' | 'Absent' | 'Half Day' | 'On Leave';
  workHours: number;
  notes: string;
}

export interface LeaveRequest {
  _id: string;
  employeeId: {
    _id: string;
    employeeCode: string;
    fullName: string;
    designation: string;
    photoUrl?: string;
    departmentId?: { _id: string; name: string; code: string } | string;
    leaveBalances?: { annual: number; sick: number; personal: number };
  };
  leaveType: 'Annual' | 'Sick' | 'Personal' | 'Unpaid';
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  reviewedBy?: { _id: string; name: string; email: string } | null;
  reviewNote?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface PayrollRecord {
  _id: string;
  employeeId: {
    _id: string;
    employeeCode: string;
    fullName: string;
    email: string;
    designation: string;
    photoUrl?: string;
    joiningDate?: string;
    departmentId?: { _id: string; name: string; code: string } | string;
  };
  month: number;
  year: number;
  basicSalary: number;
  allowances: number;
  deductions: number;
  bonus: number;
  netSalary: number;
  workingDays: number;
  presentDays: number;
  paidStatus: 'Draft' | 'Processed' | 'Paid';
  paidAt?: string | null;
  payslipNumber: string;
  notes: string;
}

export interface ActivityItem {
  _id: string;
  actorName: string;
  action: string;
  entityType: string;
  details: string;
  createdAt: string;
}

export interface DashboardData {
  stats: {
    totalEmployees: number;
    activeEmployees: number;
    inactiveEmployees: number;
    totalDepartments: number;
    presentToday: number;
    halfDayToday: number;
    absentToday: number;
    onLeaveToday: number;
    unmarkedToday: number;
  };
  monthlyAttendanceOverview: Array<{
    month: string;
    present: number;
    halfDay: number;
    absent: number;
    onLeave: number;
  }>;
  employeeGrowthChart: Array<{
    month: string;
    employees: number;
    newHires: number;
  }>;
  departmentBreakdown: Array<{
    name: string;
    code: string;
    count: number;
  }>;
  recentActivities: ActivityItem[];
  personalSummary: {
    profile: Employee | null;
    todayRecord: AttendanceRecord | null;
    monthPresent: number;
    monthHalfDay: number;
    monthAbsent: number;
    pendingLeaves: number;
    latestPayslip: PayrollRecord | null;
  } | null;
}

export interface UserAccount {
  _id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  employeeId?: {
    _id: string;
    employeeCode: string;
    fullName: string;
    designation: string;
  } | null;
  createdAt: string;
}
