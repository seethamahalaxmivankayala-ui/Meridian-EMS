import { hashPassword } from './auth.ts';
import {
  ActivityLog,
  Attendance,
  Department,
  Employee,
  LeaveRequest,
  Payroll,
  User,
} from './models.ts';

function formatDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(base: Date, delta: number): Date {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + delta);
  return d;
}

export async function logActivity(params: {
  actorId?: string | null;
  actorName: string;
  action: string;
  entityType: 'Employee' | 'Department' | 'Attendance' | 'Leave' | 'Payroll' | 'Auth';
  details: string;
}): Promise<void> {
  try {
    await ActivityLog.create({
      actorId: params.actorId || null,
      actorName: params.actorName,
      action: params.action,
      entityType: params.entityType,
      details: params.details,
    });
  } catch {
    // Non-blocking audit log write
  }
}

export async function generateNextEmployeeCode(): Promise<string> {
  const latest = await Employee.findOne({ employeeCode: /^EMP-\d+$/ })
    .sort({ employeeCode: -1 })
    .select('employeeCode')
    .lean();

  if (!latest || typeof latest.employeeCode !== 'string') {
    return 'EMP-1001';
  }
  const num = Number.parseInt(latest.employeeCode.replace('EMP-', ''), 10);
  if (!Number.isFinite(num)) {
    return `EMP-${1001 + (await Employee.countDocuments())}`;
  }
  return `EMP-${num + 1}`;
}

export async function seedInitialWorkspace(options: {
  adminName: string;
  adminEmail: string;
  adminPassword: string;
  createRoleAccounts?: boolean;
}): Promise<{ adminUserId: string; seededCounts: Record<string, number> }> {
  const today = new Date();
  const todayStr = formatDate(today);
  const currentMonth = today.getUTCMonth() + 1;
  const currentYear = today.getUTCFullYear();

  // 1. Departments
  const deptDocs = await Department.insertMany([
    {
      name: 'Engineering',
      code: 'ENG',
      description: 'Core platform architecture, backend systems, and web engineering.',
      budget: 1450000,
      location: 'New York HQ · Floor 8',
    },
    {
      name: 'Human Resources',
      code: 'HR',
      description: 'People operations, talent acquisition, compliance, and payroll.',
      budget: 520000,
      location: 'New York HQ · Floor 4',
    },
    {
      name: 'Product & Design',
      code: 'DES',
      description: 'Product strategy, UX research, and enterprise design systems.',
      budget: 680000,
      location: 'San Francisco Studio',
    },
    {
      name: 'Finance & Operations',
      code: 'FIN',
      description: 'Corporate finance, financial planning, and vendor operations.',
      budget: 610000,
      location: 'New York HQ · Floor 5',
    },
    {
      name: 'Customer Success',
      code: 'CS',
      description: 'Enterprise onboarding, technical account management, and support.',
      budget: 490000,
      location: 'Austin Hub',
    },
  ]);

  const deptMap = new Map(deptDocs.map((d) => [d.code, d._id]));

  // 2. Employees (with realistic historical joining dates for growth chart)
  const nameParts = options.adminName.trim().split(/\s+/);
  const adminFirst = nameParts[0] || 'Priya';
  const adminLast = nameParts.slice(1).join(' ') || 'Nair';

  const employeesSeed = [
    {
      employeeCode: 'EMP-1001',
      firstName: adminFirst,
      lastName: adminLast,
      fullName: `${adminFirst} ${adminLast}`.trim(),
      email: options.adminEmail.toLowerCase().trim(),
      phone: '+1 (212) 555-0142',
      address: '240 Mercer Street, Apt 8B',
      city: 'New York',
      country: 'United States',
      dateOfBirth: '1988-04-12',
      gender: 'Female',
      emergencyContactName: 'Rohan Nair',
      emergencyContactPhone: '+1 (212) 555-0198',
      photoUrl: '/src/assets/images/avatar_super_admin_1796140293976.jpg',
      departmentId: deptMap.get('ENG'),
      designation: 'VP of Operations & Platform',
      employmentType: 'Full-Time',
      joiningDate: new Date(Date.UTC(currentYear - 1, Math.max(0, currentMonth - 8), 15)),
      status: 'Active',
      workLocation: 'New York HQ',
      role: 'super_admin',
      salary: { basic: 13500, allowances: 2200, deductions: 1850, defaultBonus: 1200, currency: 'USD' },
      leaveBalances: { annual: 18, sick: 10, personal: 5 },
    },
    {
      employeeCode: 'EMP-1002',
      firstName: 'David',
      lastName: 'Mercer',
      fullName: 'David Mercer',
      email: 'hr@meridian-ems.com',
      phone: '+1 (212) 555-0164',
      address: '88 Bergen Street',
      city: 'Brooklyn',
      country: 'United States',
      dateOfBirth: '1986-09-21',
      gender: 'Male',
      emergencyContactName: 'Claire Mercer',
      emergencyContactPhone: '+1 (212) 555-0171',
      photoUrl: '/src/assets/images/avatar_hr_admin_1796140294043.jpg',
      departmentId: deptMap.get('HR'),
      designation: 'Director of People Operations',
      employmentType: 'Full-Time',
      joiningDate: new Date(Date.UTC(currentYear, Math.max(0, currentMonth - 6), 4)),
      status: 'Active',
      workLocation: 'New York HQ',
      role: 'hr_admin',
      salary: { basic: 10400, allowances: 1500, deductions: 1320, defaultBonus: 600, currency: 'USD' },
      leaveBalances: { annual: 16, sick: 9, personal: 5 },
    },
    {
      employeeCode: 'EMP-1003',
      firstName: 'Mei',
      lastName: 'Lin',
      fullName: 'Mei Lin',
      email: 'mei.lin@meridian-ems.com',
      phone: '+1 (415) 555-0128',
      address: '512 Hayes Street',
      city: 'San Francisco',
      country: 'United States',
      dateOfBirth: '1991-02-08',
      gender: 'Female',
      emergencyContactName: 'Wei Lin',
      emergencyContactPhone: '+1 (415) 555-0190',
      photoUrl: '/src/assets/images/avatar_eng_lead_1796140293418.jpg',
      departmentId: deptMap.get('ENG'),
      designation: 'Principal Software Engineer',
      employmentType: 'Full-Time',
      joiningDate: new Date(Date.UTC(currentYear, Math.max(0, currentMonth - 5), 11)),
      status: 'Active',
      workLocation: 'San Francisco Studio',
      role: 'employee',
      salary: { basic: 12200, allowances: 1800, deductions: 1650, defaultBonus: 900, currency: 'USD' },
      leaveBalances: { annual: 15, sick: 10, personal: 4 },
    },
    {
      employeeCode: 'EMP-1004',
      firstName: 'Marcus',
      lastName: 'Vance',
      fullName: 'Marcus Vance',
      email: 'marcus.vance@meridian-ems.com',
      phone: '+1 (415) 555-0183',
      address: '1920 Fulton Street',
      city: 'San Francisco',
      country: 'United States',
      dateOfBirth: '1989-11-17',
      gender: 'Male',
      emergencyContactName: 'Simone Vance',
      emergencyContactPhone: '+1 (415) 555-0115',
      photoUrl: '/src/assets/images/avatar_product_designer_1796140294245.jpg',
      departmentId: deptMap.get('DES'),
      designation: 'Staff Product Designer',
      employmentType: 'Full-Time',
      joiningDate: new Date(Date.UTC(currentYear, Math.max(0, currentMonth - 4), 19)),
      status: 'Active',
      workLocation: 'San Francisco Studio',
      role: 'employee',
      salary: { basic: 10800, allowances: 1400, deductions: 1410, defaultBonus: 500, currency: 'USD' },
      leaveBalances: { annual: 14, sick: 8, personal: 5 },
    },
    {
      employeeCode: 'EMP-1005',
      firstName: 'Sofia',
      lastName: 'Alvarez',
      fullName: 'Sofia Alvarez',
      email: 'sofia.alvarez@meridian-ems.com',
      phone: '+1 (212) 555-0137',
      address: '74 MacDougal Street',
      city: 'New York',
      country: 'United States',
      dateOfBirth: '1993-07-29',
      gender: 'Female',
      emergencyContactName: 'Carlos Alvarez',
      emergencyContactPhone: '+1 (212) 555-0155',
      photoUrl: '/src/assets/images/avatar_finance_analyst_1796140296287.jpg',
      departmentId: deptMap.get('FIN'),
      designation: 'Senior Financial Analyst',
      employmentType: 'Full-Time',
      joiningDate: new Date(Date.UTC(currentYear, Math.max(0, currentMonth - 3), 6)),
      status: 'Active',
      workLocation: 'New York HQ',
      role: 'employee',
      salary: { basic: 9200, allowances: 1100, deductions: 1120, defaultBonus: 450, currency: 'USD' },
      leaveBalances: { annual: 17, sick: 10, personal: 5 },
    },
    {
      employeeCode: 'EMP-1006',
      firstName: 'Liam',
      lastName: 'OConnor',
      fullName: "Liam O'Connor",
      email: 'liam.oconnor@meridian-ems.com',
      phone: '+1 (512) 555-0149',
      address: '410 South Congress Ave',
      city: 'Austin',
      country: 'United States',
      dateOfBirth: '1992-01-14',
      gender: 'Male',
      emergencyContactName: 'Nora OConnor',
      emergencyContactPhone: '+1 (512) 555-0102',
      photoUrl: '',
      departmentId: deptMap.get('CS'),
      designation: 'Enterprise Account Lead',
      employmentType: 'Full-Time',
      joiningDate: new Date(Date.UTC(currentYear, Math.max(0, currentMonth - 2), 9)),
      status: 'Active',
      workLocation: 'Austin Hub',
      role: 'employee',
      salary: { basic: 8400, allowances: 950, deductions: 980, defaultBonus: 700, currency: 'USD' },
      leaveBalances: { annual: 16, sick: 9, personal: 4 },
    },
    {
      employeeCode: 'EMP-1007',
      firstName: 'Hannah',
      lastName: 'Kowalski',
      fullName: 'Hannah Kowalski',
      email: 'hannah.kowalski@meridian-ems.com',
      phone: '+1 (212) 555-0191',
      address: '155 West 21st Street',
      city: 'New York',
      country: 'United States',
      dateOfBirth: '1994-10-03',
      gender: 'Female',
      emergencyContactName: 'Marek Kowalski',
      emergencyContactPhone: '+1 (212) 555-0112',
      photoUrl: '',
      departmentId: deptMap.get('ENG'),
      designation: 'Platform Reliability Engineer',
      employmentType: 'Full-Time',
      joiningDate: new Date(Date.UTC(currentYear, Math.max(0, currentMonth - 1), 14)),
      status: 'Active',
      workLocation: 'New York HQ',
      role: 'employee',
      salary: { basic: 9800, allowances: 1200, deductions: 1180, defaultBonus: 400, currency: 'USD' },
      leaveBalances: { annual: 18, sick: 10, personal: 5 },
    },
    {
      employeeCode: 'EMP-1008',
      firstName: 'Daniel',
      lastName: 'Brooks',
      fullName: 'Daniel Brooks',
      email: 'daniel.brooks@meridian-ems.com',
      phone: '+1 (512) 555-0177',
      address: '904 East 6th Street',
      city: 'Austin',
      country: 'United States',
      dateOfBirth: '1990-05-24',
      gender: 'Male',
      emergencyContactName: 'Laura Brooks',
      emergencyContactPhone: '+1 (512) 555-0122',
      photoUrl: '',
      departmentId: deptMap.get('CS'),
      designation: 'Implementation Specialist',
      employmentType: 'Contract',
      joiningDate: new Date(Date.UTC(currentYear, Math.max(0, currentMonth - 2), 22)),
      status: 'Inactive',
      workLocation: 'Austin Hub',
      role: 'employee',
      salary: { basic: 6800, allowances: 500, deductions: 740, defaultBonus: 0, currency: 'USD' },
      leaveBalances: { annual: 12, sick: 8, personal: 3 },
    },
  ];

  const empDocs = await Employee.insertMany(employeesSeed);
  const empByCode = new Map(empDocs.map((e) => [e.employeeCode, e]));

  // Assign department managers
  await Department.updateOne({ _id: deptMap.get('ENG') }, { managerId: empByCode.get('EMP-1003')?._id });
  await Department.updateOne({ _id: deptMap.get('HR') }, { managerId: empByCode.get('EMP-1002')?._id });
  await Department.updateOne({ _id: deptMap.get('DES') }, { managerId: empByCode.get('EMP-1004')?._id });
  await Department.updateOne({ _id: deptMap.get('FIN') }, { managerId: empByCode.get('EMP-1005')?._id });
  await Department.updateOne({ _id: deptMap.get('CS') }, { managerId: empByCode.get('EMP-1006')?._id });

  // 3. Create User accounts (Super Admin always created with user's chosen credentials)
  const passwordHash = hashPassword(options.adminPassword);
  const adminEmp = empByCode.get('EMP-1001')!;

  const adminUser = await User.create({
    name: adminEmp.fullName,
    email: adminEmp.email,
    passwordHash,
    role: 'super_admin',
    employeeId: adminEmp._id,
    avatarUrl: adminEmp.photoUrl,
    isActive: true,
  });

  if (options.createRoleAccounts) {
    const hrEmp = empByCode.get('EMP-1002')!;
    const engEmp = empByCode.get('EMP-1003')!;
    await User.insertMany([
      {
        name: hrEmp.fullName,
        email: hrEmp.email,
        passwordHash,
        role: 'hr_admin',
        employeeId: hrEmp._id,
        avatarUrl: hrEmp.photoUrl,
        isActive: true,
      },
      {
        name: engEmp.fullName,
        email: engEmp.email,
        passwordHash,
        role: 'employee',
        employeeId: engEmp._id,
        avatarUrl: engEmp.photoUrl,
        isActive: true,
      },
    ]);
  }

  // 4. Attendance records for recent 14 days
  const attendanceDocs: Array<Record<string, unknown>> = [];
  const activeEmps = empDocs.filter((e) => e.status === 'Active');

  for (let offset = 14; offset >= 0; offset--) {
    const dayDate = addDays(today, -offset);
    const dow = dayDate.getUTCDay();
    if (dow === 0 || dow === 6) continue; // skip weekends
    const dateStr = formatDate(dayDate);

    activeEmps.forEach((emp, idx) => {
      let status: 'Present' | 'Absent' | 'Half Day' | 'On Leave' = 'Present';
      let checkIn = '09:02';
      let checkOut = offset === 0 ? '' : '17:45';
      let workHours = offset === 0 ? 0 : 8.7;

      if (offset === 0 && emp.employeeCode === 'EMP-1006') {
        status = 'On Leave';
        checkIn = '';
        checkOut = '';
        workHours = 0;
      } else if (offset === 0 && emp.employeeCode === 'EMP-1007') {
        status = 'Absent';
        checkIn = '';
        checkOut = '';
        workHours = 0;
      } else if ((offset + idx) % 11 === 0) {
        status = 'Half Day';
        checkIn = '09:15';
        checkOut = offset === 0 ? '' : '13:30';
        workHours = offset === 0 ? 0 : 4.25;
      } else if ((offset + idx) % 17 === 0) {
        status = 'Absent';
        checkIn = '';
        checkOut = '';
        workHours = 0;
      } else {
        const minuteOffset = (idx * 3 + offset) % 18;
        checkIn = `08:${String(48 + (minuteOffset % 12)).padStart(2, '0')}`;
      }

      attendanceDocs.push({
        employeeId: emp._id,
        date: dateStr,
        checkIn,
        checkOut,
        status,
        workHours,
        notes: status === 'On Leave' ? 'Approved Annual Leave' : '',
        markedBy: adminUser._id,
      });
    });
  }

  if (attendanceDocs.length > 0) {
    await Attendance.insertMany(attendanceDocs);
  }

  // 5. Leave Requests
  const leaveDocs = await LeaveRequest.insertMany([
    {
      employeeId: empByCode.get('EMP-1006')!._id,
      leaveType: 'Annual',
      startDate: todayStr,
      endDate: formatDate(addDays(today, 2)),
      days: 3,
      reason: 'Scheduled family travel out of state.',
      status: 'Approved',
      reviewedBy: adminUser._id,
      reviewNote: 'Approved. Coverage coordinated with CS team.',
      reviewedAt: addDays(today, -3),
    },
    {
      employeeId: empByCode.get('EMP-1003')!._id,
      leaveType: 'Annual',
      startDate: formatDate(addDays(today, 5)),
      endDate: formatDate(addDays(today, 7)),
      days: 3,
      reason: 'Year-end personal travel and rest.',
      status: 'Pending',
    },
    {
      employeeId: empByCode.get('EMP-1004')!._id,
      leaveType: 'Personal',
      startDate: formatDate(addDays(today, 3)),
      endDate: formatDate(addDays(today, 3)),
      days: 1,
      reason: 'Home appointment and personal errands.',
      status: 'Pending',
    },
    {
      employeeId: empByCode.get('EMP-1005')!._id,
      leaveType: 'Sick',
      startDate: formatDate(addDays(today, -9)),
      endDate: formatDate(addDays(today, -8)),
      days: 2,
      reason: 'Seasonal flu recovery.',
      status: 'Approved',
      reviewedBy: adminUser._id,
      reviewNote: 'Wishing a quick recovery.',
      reviewedAt: addDays(today, -9),
    },
  ]);

  // 6. Payroll history for previous month & current month
  const prevMonthDate = new Date(Date.UTC(currentYear, currentMonth - 2, 1));
  const prevMonth = prevMonthDate.getUTCMonth() + 1;
  const prevYear = prevMonthDate.getUTCFullYear();

  const payrollDocs: Array<Record<string, unknown>> = [];
  for (const emp of activeEmps) {
    const basic = emp.salary.basic;
    const allowances = emp.salary.allowances;
    const deductions = emp.salary.deductions;
    const bonus = emp.salary.defaultBonus;
    const netSalary = Math.max(0, basic + allowances + bonus - deductions);

    payrollDocs.push({
      employeeId: emp._id,
      month: prevMonth,
      year: prevYear,
      basicSalary: basic,
      allowances,
      deductions,
      bonus,
      netSalary,
      workingDays: 22,
      presentDays: 21,
      paidStatus: 'Paid',
      paidAt: new Date(Date.UTC(prevYear, prevMonth - 1, 28)),
      payslipNumber: `PAY-${prevYear}${String(prevMonth).padStart(2, '0')}-${emp.employeeCode.replace('EMP-', '')}`,
      notes: 'Standard monthly payroll disbursement.',
    });

    payrollDocs.push({
      employeeId: emp._id,
      month: currentMonth,
      year: currentYear,
      basicSalary: basic,
      allowances,
      deductions,
      bonus,
      netSalary,
      workingDays: 22,
      presentDays: 20,
      paidStatus: 'Processed',
      payslipNumber: `PAY-${currentYear}${String(currentMonth).padStart(2, '0')}-${emp.employeeCode.replace('EMP-', '')}`,
      notes: 'Current cycle prepared for disbursement.',
    });
  }
  await Payroll.insertMany(payrollDocs);

  // 7. Activity logs
  await ActivityLog.insertMany([
    {
      actorId: adminUser._id,
      actorName: adminUser.name,
      action: 'Initialized Workspace',
      entityType: 'Auth',
      details: `Claimed Super Admin access and initialized ${empDocs.length} employee records across ${deptDocs.length} departments.`,
    },
    {
      actorId: adminUser._id,
      actorName: 'David Mercer',
      action: 'Processed Monthly Payroll',
      entityType: 'Payroll',
      details: `Prepared ${activeEmps.length} payslips for ${currentYear}-${String(currentMonth).padStart(2, '0')}.`,
    },
    {
      actorId: adminUser._id,
      actorName: adminUser.name,
      action: 'Approved Leave Request',
      entityType: 'Leave',
      details: "Approved 3-day Annual leave for Liam O'Connor.",
    },
    {
      actorId: adminUser._id,
      actorName: 'Mei Lin',
      action: 'Submitted Leave Request',
      entityType: 'Leave',
      details: 'Requested 3 days of Annual leave awaiting HR review.',
    },
  ]);

  return {
    adminUserId: String(adminUser._id),
    seededCounts: {
      departments: deptDocs.length,
      employees: empDocs.length,
      attendance: attendanceDocs.length,
      leaves: leaveDocs.length,
      payroll: payrollDocs.length,
    },
  };
}
