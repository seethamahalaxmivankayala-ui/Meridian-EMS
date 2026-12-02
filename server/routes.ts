import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import {
  type AuthedRequest,
  asSafeNumber,
  asSafeString,
  hashPassword,
  requireAuth,
  requireRole,
  signAuthToken,
  verifyPassword,
} from './auth.ts';
import {
  ActivityLog,
  Attendance,
  Department,
  Employee,
  LeaveRequest,
  Payroll,
  User,
  type UserRole,
} from './models.ts';
import {
  generateNextEmployeeCode,
  logActivity,
  seedInitialWorkspace,
} from './seed.ts';

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, and WebP images up to 2MB are allowed'));
    }
  },
});

function isValidObjectId(id: unknown): id is string {
  return typeof id === 'string' && mongoose.isValidObjectId(id);
}

function calcDaysBetween(startStr: string, endStr: string): number {
  const start = new Date(`${startStr}T00:00:00Z`);
  const end = new Date(`${endStr}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return 0;
  }
  return Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
}

function calcWorkHours(checkIn: string, checkOut: string): number {
  const [inH, inM] = checkIn.split(':').map(Number);
  const [outH, outM] = checkOut.split(':').map(Number);
  if (
    !Number.isFinite(inH) ||
    !Number.isFinite(inM) ||
    !Number.isFinite(outH) ||
    !Number.isFinite(outM)
  ) {
    return 0;
  }
  const diffMin = outH * 60 + outM - (inH * 60 + inM);
  return diffMin > 0 ? Math.round((diffMin / 60) * 100) / 100 : 0;
}

function getMonthLabels(count = 6): Array<{ year: number; month: number; label: string; ym: string }> {
  const now = new Date();
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const result: Array<{ year: number; month: number; label: string; ym: string }> = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    result.push({
      year: y,
      month: m,
      label: `${names[m - 1]} ${String(y).slice(-2)}`,
      ym: `${y}-${String(m).padStart(2, '0')}`,
    });
  }
  return result;
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // ---------------- AUTH ROUTES ----------------

  router.get('/auth/status', async (_req, res) => {
    const userCount = await User.countDocuments();
    const envAdminPassword = process.env.ADMIN_PASSWORD?.trim();
    res.json({
      needsBootstrap: userCount === 0 && !envAdminPassword,
      userCount,
    });
  });

  router.post('/auth/bootstrap', async (req, res) => {
    const existingCount = await User.countDocuments();
    if (existingCount > 0 || process.env.ADMIN_PASSWORD?.trim()) {
      res.status(409).json({ error: 'Workspace has already been initialized' });
      return;
    }

    const name = asSafeString(req.body?.name, 80);
    const email = asSafeString(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const initializeSampleData = req.body?.initializeSampleData !== false;
    const createRoleAccounts = req.body?.createRoleAccounts !== false;

    if (!name || !email || !email.includes('@')) {
      res.status(400).json({ error: 'Valid full name and email address are required' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters' });
      return;
    }

    if (initializeSampleData) {
      const { adminUserId } = await seedInitialWorkspace({
        adminName: name,
        adminEmail: email,
        adminPassword: password,
        createRoleAccounts,
      });

      const user = await User.findById(adminUserId).lean();
      if (!user) {
        res.status(500).json({ error: 'Failed to load created administrator' });
        return;
      }

      const token = signAuthToken({
        sub: String(user._id),
        role: 'super_admin',
        email: String(user.email),
      });

      res.status(201).json({
        token,
        user: {
          id: String(user._id),
          name: user.name,
          email: user.email,
          role: user.role,
          employeeId: user.employeeId ? String(user.employeeId) : null,
          avatarUrl: user.avatarUrl || '',
        },
      });
      return;
    }

    const passwordHash = hashPassword(password);
    const adminUser = await User.create({
      name,
      email,
      passwordHash,
      role: 'super_admin',
      isActive: true,
    });

    await logActivity({
      actorId: String(adminUser._id),
      actorName: name,
      action: 'Initialized Workspace',
      entityType: 'Auth',
      details: 'Claimed Super Admin access on clean workspace.',
    });

    const token = signAuthToken({
      sub: String(adminUser._id),
      role: 'super_admin',
      email: String(adminUser.email),
    });

    res.status(201).json({
      token,
      user: {
        id: String(adminUser._id),
        name: adminUser.name,
        email: adminUser.email,
        role: adminUser.role,
        employeeId: null,
        avatarUrl: '',
      },
    });
  });

  router.post('/auth/login', async (req, res) => {
    const email = asSafeString(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }

    // Optional env-configured Super Admin override
    const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const envPassword = process.env.ADMIN_PASSWORD?.trim();
    if (envEmail && envPassword && email === envEmail && password === envPassword) {
      let user = await User.findOne({ email: envEmail });
      if (!user) {
        user = await User.create({
          name: 'System Super Admin',
          email: envEmail,
          passwordHash: hashPassword(envPassword),
          role: 'super_admin',
          isActive: true,
        });
      }
      const token = signAuthToken({
        sub: String(user._id),
        role: user.role as UserRole,
        email: String(user.email),
      });
      res.json({
        token,
        user: {
          id: String(user._id),
          name: user.name,
          email: user.email,
          role: user.role,
          employeeId: user.employeeId ? String(user.employeeId) : null,
          avatarUrl: user.avatarUrl || '',
        },
      });
      return;
    }

    const user = await User.findOne({ email });
    if (!user || !verifyPassword(password, String(user.passwordHash))) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }
    if (!user.isActive) {
      res.status(403).json({ error: 'This account has been deactivated by an administrator' });
      return;
    }

    const token = signAuthToken({
      sub: String(user._id),
      role: user.role as UserRole,
      email: String(user.email),
    });

    await logActivity({
      actorId: String(user._id),
      actorName: String(user.name),
      action: 'Signed In',
      entityType: 'Auth',
      details: `Authenticated as ${String(user.role).replace('_', ' ')}.`,
    });

    res.json({
      token,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        employeeId: user.employeeId ? String(user.employeeId) : null,
        avatarUrl: user.avatarUrl || '',
      },
    });
  });

  router.get('/auth/me', requireAuth, async (req: AuthedRequest, res) => {
    const authUser = req.authUser!;
    let employee = null;
    if (authUser.employeeId) {
      employee = await Employee.findById(authUser.employeeId)
        .populate('departmentId', 'name code location')
        .lean();
    }
    res.json({ user: authUser, employee });
  });

  router.post('/auth/change-password', requireAuth, async (req: AuthedRequest, res) => {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters' });
      return;
    }

    const user = await User.findById(req.authUser!.id);
    if (!user || !verifyPassword(currentPassword, String(user.passwordHash))) {
      res.status(400).json({ error: 'Current password is incorrect' });
      return;
    }

    user.passwordHash = hashPassword(newPassword);
    await user.save();

    res.json({ message: 'Password updated successfully' });
  });

  // ---------------- USER ACCESS & ROLES (SUPER ADMIN) ----------------

  router.get('/users', requireAuth, requireRole('super_admin'), async (_req, res) => {
    const users = await User.find()
      .select('-passwordHash')
      .populate('employeeId', 'employeeCode fullName designation departmentId')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ users });
  });

  router.post('/users', requireAuth, requireRole('super_admin'), async (req: AuthedRequest, res) => {
    const name = asSafeString(req.body?.name, 80);
    const email = asSafeString(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const roleRaw = asSafeString(req.body?.role, 20);
    const employeeIdRaw = req.body?.employeeId;

    if (!name || !email || !email.includes('@') || password.length < 8) {
      res.status(400).json({ error: 'Valid name, email, and password (8+ chars) are required' });
      return;
    }
    const role: UserRole =
      roleRaw === 'super_admin' || roleRaw === 'hr_admin' || roleRaw === 'employee'
        ? roleRaw
        : 'employee';

    const existing = await User.findOne({ email });
    if (existing) {
      res.status(409).json({ error: 'A user account with this email already exists' });
      return;
    }

    let linkedEmployeeId: string | null = null;
    let avatarUrl = '';
    if (isValidObjectId(employeeIdRaw)) {
      const emp = await Employee.findById(employeeIdRaw);
      if (emp) {
        linkedEmployeeId = String(emp._id);
        avatarUrl = emp.photoUrl || '';
        emp.role = role;
        await emp.save();
      }
    }

    const user = await User.create({
      name,
      email,
      passwordHash: hashPassword(password),
      role,
      employeeId: linkedEmployeeId,
      avatarUrl,
      isActive: true,
    });

    await logActivity({
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      action: 'Created User Account',
      entityType: 'Auth',
      details: `Provisioned ${role} portal access for ${email}.`,
    });

    res.status(201).json({
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        employeeId: user.employeeId,
        isActive: user.isActive,
      },
    });
  });

  router.patch('/users/:id', requireAuth, requireRole('super_admin'), async (req: AuthedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid user ID' });
      return;
    }

    const user = await User.findById(id);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    if (typeof req.body?.role === 'string') {
      const nextRole = req.body.role;
      if (!['super_admin', 'hr_admin', 'employee'].includes(nextRole)) {
        res.status(400).json({ error: 'Invalid role' });
        return;
      }
      if (user.role === 'super_admin' && nextRole !== 'super_admin') {
        const superAdminCount = await User.countDocuments({ role: 'super_admin', isActive: true });
        if (superAdminCount <= 1) {
          res.status(400).json({ error: 'Cannot demote the last active Super Admin' });
          return;
        }
      }
      user.role = nextRole;
      if (user.employeeId) {
        await Employee.updateOne({ _id: user.employeeId }, { role: nextRole });
      }
    }

    if (typeof req.body?.isActive === 'boolean') {
      if (user.role === 'super_admin' && !req.body.isActive) {
        const superAdminCount = await User.countDocuments({ role: 'super_admin', isActive: true });
        if (superAdminCount <= 1) {
          res.status(400).json({ error: 'Cannot deactivate the last active Super Admin' });
          return;
        }
      }
      user.isActive = req.body.isActive;
    }

    if (typeof req.body?.newPassword === 'string' && req.body.newPassword.length > 0) {
      if (req.body.newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters' });
        return;
      }
      user.passwordHash = hashPassword(req.body.newPassword);
    }

    await user.save();

    await logActivity({
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      action: 'Updated User Access',
      entityType: 'Auth',
      details: `Updated access settings for ${user.email} (${user.role}).`,
    });

    res.json({
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
      },
    });
  });

  router.delete('/users/:id', requireAuth, requireRole('super_admin'), async (req: AuthedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid user ID' });
      return;
    }
    if (id === req.authUser!.id) {
      res.status(400).json({ error: 'You cannot delete your own active account' });
      return;
    }

    const user = await User.findById(id);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (user.role === 'super_admin') {
      const superAdminCount = await User.countDocuments({ role: 'super_admin', isActive: true });
      if (superAdminCount <= 1) {
        res.status(400).json({ error: 'Cannot delete the last active Super Admin' });
        return;
      }
    }

    await User.deleteOne({ _id: id });
    res.json({ message: 'User account removed' });
  });

  // ---------------- DASHBOARD ----------------

  router.get('/dashboard', requireAuth, async (req: AuthedRequest, res) => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const currentYM = todayStr.slice(0, 7);

    const [
      totalEmployees,
      activeEmployees,
      inactiveEmployees,
      totalDepartments,
      todayAttendance,
      todayApprovedLeaves,
      allEmployees,
      departments,
      recentActivities,
    ] = await Promise.all([
      Employee.countDocuments(),
      Employee.countDocuments({ status: 'Active' }),
      Employee.countDocuments({ status: 'Inactive' }),
      Department.countDocuments(),
      Attendance.find({ date: todayStr }).lean(),
      LeaveRequest.find({
        status: 'Approved',
        startDate: { $lte: todayStr },
        endDate: { $gte: todayStr },
      }).lean(),
      Employee.find().select('joiningDate status departmentId').lean(),
      Department.find().select('name code').lean(),
      ActivityLog.find().sort({ createdAt: -1 }).limit(10).lean(),
    ]);

    const presentToday = todayAttendance.filter((a) => a.status === 'Present').length;
    const halfDayToday = todayAttendance.filter((a) => a.status === 'Half Day').length;
    const attendanceOnLeaveIds = new Set(
      todayAttendance.filter((a) => a.status === 'On Leave').map((a) => String(a.employeeId))
    );
    for (const lv of todayApprovedLeaves) {
      attendanceOnLeaveIds.add(String(lv.employeeId));
    }
    const onLeaveToday = attendanceOnLeaveIds.size;
    const explicitAbsentToday = todayAttendance.filter((a) => a.status === 'Absent').length;
    const recordedTodayCount = new Set(todayAttendance.map((a) => String(a.employeeId))).size;
    const unrecordedActive = Math.max(0, activeEmployees - recordedTodayCount);
    const absentToday = explicitAbsentToday + (recordedTodayCount > 0 ? 0 : 0);

    // Monthly Attendance Overview (last 6 months)
    const months = getMonthLabels(6);
    const earliestYM = months[0].ym;
    const attendanceSince = await Attendance.find({
      date: { $gte: `${earliestYM}-01` },
    }).lean();

    const monthlyAttendanceOverview = months.map((m) => {
      const records = attendanceSince.filter((a) => a.date.startsWith(m.ym));
      return {
        month: m.label,
        present: records.filter((r) => r.status === 'Present').length,
        halfDay: records.filter((r) => r.status === 'Half Day').length,
        absent: records.filter((r) => r.status === 'Absent').length,
        onLeave: records.filter((r) => r.status === 'On Leave').length,
      };
    });

    // Employee Growth Chart (cumulative headcount over last 6 months)
    const employeeGrowthChart = months.map((m) => {
      const monthEnd = new Date(Date.UTC(m.year, m.month, 0, 23, 59, 59));
      const monthStart = new Date(Date.UTC(m.year, m.month - 1, 1));
      const cumulative = allEmployees.filter((e) => new Date(e.joiningDate) <= monthEnd).length;
      const newHires = allEmployees.filter((e) => {
        const jd = new Date(e.joiningDate);
        return jd >= monthStart && jd <= monthEnd;
      }).length;
      return {
        month: m.label,
        employees: cumulative,
        newHires,
      };
    });

    const departmentBreakdown = departments.map((d) => ({
      name: d.name,
      code: d.code,
      count: allEmployees.filter((e) => String(e.departmentId) === String(d._id) && e.status === 'Active').length,
    }));

    let personalSummary = null;
    if (req.authUser!.employeeId) {
      const empId = req.authUser!.employeeId;
      const [myProfile, myMonthAttendance, myTodayRecord, myPendingLeaves, myLatestPayslip] =
        await Promise.all([
          Employee.findById(empId).populate('departmentId', 'name code').lean(),
          Attendance.find({ employeeId: empId, date: { $regex: `^${currentYM}` } }).lean(),
          Attendance.findOne({ employeeId: empId, date: todayStr }).lean(),
          LeaveRequest.countDocuments({ employeeId: empId, status: 'Pending' }),
          Payroll.findOne({ employeeId: empId }).sort({ year: -1, month: -1 }).lean(),
        ]);

      personalSummary = {
        profile: myProfile,
        todayRecord: myTodayRecord,
        monthPresent: myMonthAttendance.filter((a) => a.status === 'Present').length,
        monthHalfDay: myMonthAttendance.filter((a) => a.status === 'Half Day').length,
        monthAbsent: myMonthAttendance.filter((a) => a.status === 'Absent').length,
        pendingLeaves: myPendingLeaves,
        latestPayslip: myLatestPayslip,
      };
    }

    res.json({
      stats: {
        totalEmployees,
        activeEmployees,
        inactiveEmployees,
        totalDepartments,
        presentToday,
        halfDayToday,
        absentToday,
        onLeaveToday,
        unmarkedToday: unrecordedActive,
      },
      monthlyAttendanceOverview,
      employeeGrowthChart,
      departmentBreakdown,
      recentActivities,
      personalSummary,
    });
  });

  router.get('/activities', requireAuth, async (_req, res) => {
    const activities = await ActivityLog.find().sort({ createdAt: -1 }).limit(30).lean();
    res.json({ activities });
  });

  // ---------------- EMPLOYEES & DIRECTORY ----------------

  router.get('/directory', requireAuth, async (_req, res) => {
    const employees = await Employee.find({ status: 'Active' })
      .select('employeeCode fullName email phone photoUrl departmentId designation workLocation employmentType')
      .populate('departmentId', 'name code')
      .sort({ fullName: 1 })
      .lean();
    res.json({ employees });
  });

  router.get('/employees/me', requireAuth, async (req: AuthedRequest, res) => {
    if (!req.authUser!.employeeId) {
      res.status(404).json({ error: 'No employee profile is linked to this account' });
      return;
    }
    const employee = await Employee.findById(req.authUser!.employeeId)
      .populate('departmentId', 'name code location')
      .lean();
    if (!employee) {
      res.status(404).json({ error: 'Employee profile not found' });
      return;
    }
    res.json({ employee });
  });

  router.get(
    '/employees',
    requireAuth,
    requireRole('super_admin', 'hr_admin'),
    async (req: AuthedRequest, res) => {
      const search = asSafeString(req.query.search, 100);
      const departmentId = asSafeString(req.query.departmentId, 50);
      const status = asSafeString(req.query.status, 20);
      const sortBy = asSafeString(req.query.sortBy, 30) || 'createdAt';
      const sortDir = req.query.sortDir === 'asc' ? 1 : -1;
      const page = Math.max(1, Math.floor(asSafeNumber(req.query.page, 1, 1)));
      const limit = Math.min(100, Math.max(1, Math.floor(asSafeNumber(req.query.limit, 10, 1))));

      const filter: Record<string, unknown> = {};
      if (search) {
        const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(escaped, 'i');
        filter.$or = [
          { fullName: regex },
          { employeeCode: regex },
          { email: regex },
          { designation: regex },
        ];
      }
      if (departmentId && isValidObjectId(departmentId)) {
        filter.departmentId = departmentId;
      }
      if (status === 'Active' || status === 'Inactive') {
        filter.status = status;
      }

      const allowedSortFields: Record<string, string> = {
        fullName: 'fullName',
        employeeCode: 'employeeCode',
        joiningDate: 'joiningDate',
        status: 'status',
        basicSalary: 'salary.basic',
        createdAt: 'createdAt',
      };
      const sortField = allowedSortFields[sortBy] || 'createdAt';

      const [total, employees] = await Promise.all([
        Employee.countDocuments(filter),
        Employee.find(filter)
          .populate('departmentId', 'name code location')
          .sort({ [sortField]: sortDir })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
      ]);

      res.json({
        employees,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      });
    }
  );

  router.get('/employees/:id', requireAuth, async (req: AuthedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid employee ID' });
      return;
    }

    if (req.authUser!.role === 'employee' && req.authUser!.employeeId !== id) {
      res.status(403).json({ error: 'You can only view your own employee profile' });
      return;
    }

    const employee = await Employee.findById(id)
      .populate('departmentId', 'name code location')
      .lean();
    if (!employee) {
      res.status(404).json({ error: 'Employee not found' });
      return;
    }

    res.json({ employee });
  });

  router.post(
    '/employees',
    requireAuth,
    requireRole('super_admin', 'hr_admin'),
    async (req: AuthedRequest, res) => {
      const firstName = asSafeString(req.body?.firstName, 60);
      const lastName = asSafeString(req.body?.lastName, 60);
      const email = asSafeString(req.body?.email, 120).toLowerCase();
      const departmentId = req.body?.departmentId;
      const designation = asSafeString(req.body?.designation, 100);
      const joiningDateRaw = asSafeString(req.body?.joiningDate, 30);

      if (!firstName || !lastName || !email || !email.includes('@') || !designation) {
        res.status(400).json({ error: 'First name, last name, valid email, and designation are required' });
        return;
      }
      if (!isValidObjectId(departmentId)) {
        res.status(400).json({ error: 'Valid department is required' });
        return;
      }

      const deptExists = await Department.exists({ _id: departmentId });
      if (!deptExists) {
        res.status(404).json({ error: 'Selected department does not exist' });
        return;
      }

      const existingEmail = await Employee.exists({ email });
      if (existingEmail) {
        res.status(409).json({ error: 'An employee with this email already exists' });
        return;
      }

      const requestedRole = asSafeString(req.body?.role, 20) as UserRole;
      let role: UserRole =
        requestedRole === 'super_admin' || requestedRole === 'hr_admin' || requestedRole === 'employee'
          ? requestedRole
          : 'employee';
      if (req.authUser!.role === 'hr_admin' && role === 'super_admin') {
        role = 'hr_admin';
      }

      const employeeCode = await generateNextEmployeeCode();
      const joiningDate = joiningDateRaw ? new Date(joiningDateRaw) : new Date();
      if (Number.isNaN(joiningDate.getTime())) {
        res.status(400).json({ error: 'Invalid joining date' });
        return;
      }

      const basic = asSafeNumber(req.body?.salary?.basic, 0, 0);
      const allowances = asSafeNumber(req.body?.salary?.allowances, 0, 0);
      const deductions = asSafeNumber(req.body?.salary?.deductions, 0, 0);
      const defaultBonus = asSafeNumber(req.body?.salary?.defaultBonus, 0, 0);

      const employee = await Employee.create({
        employeeCode,
        firstName,
        lastName,
        fullName: `${firstName} ${lastName}`,
        email,
        phone: asSafeString(req.body?.phone, 40),
        address: asSafeString(req.body?.address, 200),
        city: asSafeString(req.body?.city, 80),
        country: asSafeString(req.body?.country, 80) || 'United States',
        dateOfBirth: asSafeString(req.body?.dateOfBirth, 20),
        gender: ['Female', 'Male', 'Non-Binary', 'Prefer not to say'].includes(req.body?.gender)
          ? req.body.gender
          : 'Prefer not to say',
        emergencyContactName: asSafeString(req.body?.emergencyContactName, 80),
        emergencyContactPhone: asSafeString(req.body?.emergencyContactPhone, 40),
        photoUrl: asSafeString(req.body?.photoUrl, 300),
        departmentId,
        designation,
        employmentType: ['Full-Time', 'Part-Time', 'Contract'].includes(req.body?.employmentType)
          ? req.body.employmentType
          : 'Full-Time',
        joiningDate,
        status: req.body?.status === 'Inactive' ? 'Inactive' : 'Active',
        workLocation: asSafeString(req.body?.workLocation, 100) || 'Headquarters',
        role,
        salary: {
          basic,
          allowances,
          deductions,
          defaultBonus,
          currency: 'USD',
        },
        leaveBalances: {
          annual: asSafeNumber(req.body?.leaveBalances?.annual, 18, 0),
          sick: asSafeNumber(req.body?.leaveBalances?.sick, 10, 0),
          personal: asSafeNumber(req.body?.leaveBalances?.personal, 5, 0),
        },
      });

      if (req.body?.createPortalAccount && typeof req.body?.portalPassword === 'string') {
        if (req.body.portalPassword.length < 8) {
          await Employee.deleteOne({ _id: employee._id });
          res.status(400).json({ error: 'Portal account password must be at least 8 characters' });
          return;
        }
        const existingUser = await User.exists({ email });
        if (!existingUser) {
          await User.create({
            name: employee.fullName,
            email,
            passwordHash: hashPassword(req.body.portalPassword),
            role,
            employeeId: employee._id,
            avatarUrl: employee.photoUrl || '',
            isActive: employee.status === 'Active',
          });
        }
      }

      const populated = await Employee.findById(employee._id)
        .populate('departmentId', 'name code location')
        .lean();

      await logActivity({
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        action: 'Added Employee',
        entityType: 'Employee',
        details: `Created profile for ${employee.fullName} (${employee.employeeCode}).`,
      });

      res.status(201).json({ employee: populated });
    }
  );

  router.put('/employees/:id', requireAuth, async (req: AuthedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid employee ID' });
      return;
    }

    const employee = await Employee.findById(id);
    if (!employee) {
      res.status(404).json({ error: 'Employee not found' });
      return;
    }

    // Employees may only update their own personal contact info
    if (req.authUser!.role === 'employee') {
      if (req.authUser!.employeeId !== id) {
        res.status(403).json({ error: 'Insufficient permissions to edit this employee' });
        return;
      }
      employee.phone = asSafeString(req.body?.phone, 40) ?? employee.phone;
      employee.address = asSafeString(req.body?.address, 200) ?? employee.address;
      employee.city = asSafeString(req.body?.city, 80) ?? employee.city;
      employee.country = asSafeString(req.body?.country, 80) || employee.country;
      employee.emergencyContactName = asSafeString(req.body?.emergencyContactName, 80);
      employee.emergencyContactPhone = asSafeString(req.body?.emergencyContactPhone, 40);
      await employee.save();
      const populated = await Employee.findById(id).populate('departmentId', 'name code location').lean();
      res.json({ employee: populated });
      return;
    }

    if (req.authUser!.role === 'hr_admin' && employee.role === 'super_admin') {
      res.status(403).json({ error: 'HR Admins cannot modify Super Admin profiles' });
      return;
    }

    const firstName = asSafeString(req.body?.firstName, 60) || employee.firstName;
    const lastName = asSafeString(req.body?.lastName, 60) || employee.lastName;
    const email = asSafeString(req.body?.email, 120).toLowerCase() || employee.email;

    if (email !== employee.email) {
      const conflict = await Employee.exists({ email, _id: { $ne: id } });
      if (conflict) {
        res.status(409).json({ error: 'Another employee already uses this email' });
        return;
      }
    }

    if (req.body?.departmentId) {
      if (!isValidObjectId(req.body.departmentId)) {
        res.status(400).json({ error: 'Invalid department ID' });
        return;
      }
      employee.departmentId = req.body.departmentId;
    }

    employee.firstName = firstName;
    employee.lastName = lastName;
    employee.fullName = `${firstName} ${lastName}`;
    employee.email = email;
    employee.phone = asSafeString(req.body?.phone, 40);
    employee.address = asSafeString(req.body?.address, 200);
    employee.city = asSafeString(req.body?.city, 80);
    employee.country = asSafeString(req.body?.country, 80) || employee.country;
    employee.dateOfBirth = asSafeString(req.body?.dateOfBirth, 20);
    if (['Female', 'Male', 'Non-Binary', 'Prefer not to say'].includes(req.body?.gender)) {
      employee.gender = req.body.gender;
    }
    employee.emergencyContactName = asSafeString(req.body?.emergencyContactName, 80);
    employee.emergencyContactPhone = asSafeString(req.body?.emergencyContactPhone, 40);
    if (typeof req.body?.designation === 'string' && req.body.designation.trim()) {
      employee.designation = asSafeString(req.body.designation, 100);
    }
    if (['Full-Time', 'Part-Time', 'Contract'].includes(req.body?.employmentType)) {
      employee.employmentType = req.body.employmentType;
    }
    if (typeof req.body?.joiningDate === 'string' && req.body.joiningDate) {
      const jd = new Date(req.body.joiningDate);
      if (!Number.isNaN(jd.getTime())) employee.joiningDate = jd;
    }
    if (req.body?.status === 'Active' || req.body?.status === 'Inactive') {
      employee.status = req.body.status;
    }
    if (typeof req.body?.workLocation === 'string') {
      employee.workLocation = asSafeString(req.body.workLocation, 100) || employee.workLocation;
    }
    if (req.authUser!.role === 'super_admin' && ['super_admin', 'hr_admin', 'employee'].includes(req.body?.role)) {
      employee.role = req.body.role;
    }

    if (req.body?.salary) {
      employee.salary = {
        basic: asSafeNumber(req.body.salary.basic, employee.salary.basic, 0),
        allowances: asSafeNumber(req.body.salary.allowances, employee.salary.allowances, 0),
        deductions: asSafeNumber(req.body.salary.deductions, employee.salary.deductions, 0),
        defaultBonus: asSafeNumber(req.body.salary.defaultBonus, employee.salary.defaultBonus, 0),
        currency: 'USD',
      };
    }

    if (req.body?.leaveBalances) {
      employee.leaveBalances = {
        annual: asSafeNumber(req.body.leaveBalances.annual, employee.leaveBalances.annual, 0),
        sick: asSafeNumber(req.body.leaveBalances.sick, employee.leaveBalances.sick, 0),
        personal: asSafeNumber(req.body.leaveBalances.personal, employee.leaveBalances.personal, 0),
      };
    }

    await employee.save();

    // Sync linked user account if one exists
    await User.updateOne(
      { employeeId: employee._id },
      {
        name: employee.fullName,
        email: employee.email,
        isActive: employee.status === 'Active',
        role: employee.role,
      }
    );

    const populated = await Employee.findById(id).populate('departmentId', 'name code location').lean();

    await logActivity({
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      action: 'Updated Employee',
      entityType: 'Employee',
      details: `Updated employee details for ${employee.fullName} (${employee.employeeCode}).`,
    });

    res.json({ employee: populated });
  });

  router.delete(
    '/employees/:id',
    requireAuth,
    requireRole('super_admin', 'hr_admin'),
    async (req: AuthedRequest, res) => {
      const { id } = req.params;
      if (!isValidObjectId(id)) {
        res.status(400).json({ error: 'Invalid employee ID' });
        return;
      }

      const employee = await Employee.findById(id);
      if (!employee) {
        res.status(404).json({ error: 'Employee not found' });
        return;
      }
      if (employee.role === 'super_admin' && req.authUser!.role !== 'super_admin') {
        res.status(403).json({ error: 'HR Admins cannot delete Super Admin records' });
        return;
      }
      if (req.authUser!.employeeId === id) {
        res.status(400).json({ error: 'You cannot delete your own active employee profile' });
        return;
      }

      await Promise.all([
        Employee.deleteOne({ _id: id }),
        User.deleteOne({ employeeId: id }),
        Attendance.deleteMany({ employeeId: id }),
        LeaveRequest.deleteMany({ employeeId: id }),
        Payroll.deleteMany({ employeeId: id }),
        Department.updateMany({ managerId: id }, { $set: { managerId: null } }),
      ]);

      await logActivity({
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        action: 'Deleted Employee',
        entityType: 'Employee',
        details: `Removed employee record ${employee.fullName} (${employee.employeeCode}).`,
      });

      res.json({ message: 'Employee deleted successfully' });
    }
  );

  router.post(
    '/employees/:id/photo',
    requireAuth,
    upload.single('photo'),
    async (req: AuthedRequest, res) => {
      const { id } = req.params;
      if (!isValidObjectId(id)) {
        res.status(400).json({ error: 'Invalid employee ID' });
        return;
      }
      if (req.authUser!.role === 'employee' && req.authUser!.employeeId !== id) {
        res.status(403).json({ error: 'You can only update your own photo' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'No image file provided' });
        return;
      }

      const employee = await Employee.findById(id);
      if (!employee) {
        res.status(404).json({ error: 'Employee not found' });
        return;
      }

      const extMap: Record<string, string> = {
        'image/jpeg': '.jpg',
        'image/png': '.png',
        'image/webp': '.webp',
      };
      const ext = extMap[req.file.mimetype] || '.jpg';
      const fileName = `emp-${crypto.randomUUID()}${ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, fileName);

      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload destination' });
        return;
      }

      fs.writeFileSync(targetPath, req.file.buffer);
      const photoUrl = `/uploads/${fileName}`;

      employee.photoUrl = photoUrl;
      await employee.save();
      await User.updateOne({ employeeId: employee._id }, { avatarUrl: photoUrl });

      await logActivity({
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        action: 'Updated Photo',
        entityType: 'Employee',
        details: `Uploaded new profile photo for ${employee.fullName}.`,
      });

      res.json({ photoUrl });
    }
  );

  // ---------------- DEPARTMENTS ----------------

  router.get('/departments', requireAuth, async (_req, res) => {
    const [departments, employees] = await Promise.all([
      Department.find().populate('managerId', 'fullName employeeCode photoUrl designation').sort({ name: 1 }).lean(),
      Employee.find()
        .select('employeeCode fullName email designation status departmentId photoUrl workLocation')
        .sort({ fullName: 1 })
        .lean(),
    ]);

    const enriched = departments.map((dept) => {
      const deptEmployees = employees.filter((e) => String(e.departmentId) === String(dept._id));
      return {
        ...dept,
        employeeCount: deptEmployees.length,
        activeCount: deptEmployees.filter((e) => e.status === 'Active').length,
        employees: deptEmployees,
      };
    });

    res.json({ departments: enriched });
  });

  router.post(
    '/departments',
    requireAuth,
    requireRole('super_admin', 'hr_admin'),
    async (req: AuthedRequest, res) => {
      const name = asSafeString(req.body?.name, 80);
      const code = asSafeString(req.body?.code, 12).toUpperCase();
      const description = asSafeString(req.body?.description, 300);
      const location = asSafeString(req.body?.location, 100) || 'Headquarters';
      const budget = asSafeNumber(req.body?.budget, 0, 0);
      const managerId = isValidObjectId(req.body?.managerId) ? req.body.managerId : null;

      if (!name || !code) {
        res.status(400).json({ error: 'Department name and code are required' });
        return;
      }

      const duplicate = await Department.exists({ $or: [{ name }, { code }] });
      if (duplicate) {
        res.status(409).json({ error: 'A department with this name or code already exists' });
        return;
      }

      const dept = await Department.create({
        name,
        code,
        description,
        location,
        budget,
        managerId,
      });

      await logActivity({
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        action: 'Created Department',
        entityType: 'Department',
        details: `Added department ${name} (${code}).`,
      });

      res.status(201).json({ department: dept });
    }
  );

  router.put(
    '/departments/:id',
    requireAuth,
    requireRole('super_admin', 'hr_admin'),
    async (req: AuthedRequest, res) => {
      const { id } = req.params;
      if (!isValidObjectId(id)) {
        res.status(400).json({ error: 'Invalid department ID' });
        return;
      }

      const dept = await Department.findById(id);
      if (!dept) {
        res.status(404).json({ error: 'Department not found' });
        return;
      }

      const name = asSafeString(req.body?.name, 80) || dept.name;
      const code = asSafeString(req.body?.code, 12).toUpperCase() || dept.code;

      const conflict = await Department.exists({
        _id: { $ne: id },
        $or: [{ name }, { code }],
      });
      if (conflict) {
        res.status(409).json({ error: 'Another department already uses this name or code' });
        return;
      }

      dept.name = name;
      dept.code = code;
      dept.description = asSafeString(req.body?.description, 300);
      dept.location = asSafeString(req.body?.location, 100) || dept.location;
      dept.budget = asSafeNumber(req.body?.budget, dept.budget, 0);
      dept.managerId = isValidObjectId(req.body?.managerId) ? req.body.managerId : null;

      await dept.save();

      await logActivity({
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        action: 'Updated Department',
        entityType: 'Department',
        details: `Updated department ${dept.name} (${dept.code}).`,
      });

      res.json({ department: dept });
    }
  );

  router.delete(
    '/departments/:id',
    requireAuth,
    requireRole('super_admin', 'hr_admin'),
    async (req: AuthedRequest, res) => {
      const { id } = req.params;
      if (!isValidObjectId(id)) {
        res.status(400).json({ error: 'Invalid department ID' });
        return;
      }

      const assignedCount = await Employee.countDocuments({ departmentId: id });
      if (assignedCount > 0) {
        res.status(400).json({
          error: `Cannot delete department while ${assignedCount} employee(s) are assigned. Reassign them first.`,
        });
        return;
      }

      const dept = await Department.findByIdAndDelete(id);
      if (!dept) {
        res.status(404).json({ error: 'Department not found' });
        return;
      }

      await logActivity({
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        action: 'Deleted Department',
        entityType: 'Department',
        details: `Deleted department ${dept.name} (${dept.code}).`,
      });

      res.json({ message: 'Department deleted successfully' });
    }
  );

  router.post(
    '/departments/:id/assign',
    requireAuth,
    requireRole('super_admin', 'hr_admin'),
    async (req: AuthedRequest, res) => {
      const { id } = req.params;
      if (!isValidObjectId(id)) {
        res.status(400).json({ error: 'Invalid department ID' });
        return;
      }
      const dept = await Department.findById(id);
      if (!dept) {
        res.status(404).json({ error: 'Department not found' });
        return;
      }

      const rawIds = Array.isArray(req.body?.employeeIds) ? req.body.employeeIds : [];
      const validIds = rawIds.filter((empId: unknown) => isValidObjectId(empId));
      if (validIds.length === 0) {
        res.status(400).json({ error: 'Select at least one valid employee to assign' });
        return;
      }

      await Employee.updateMany(
        { _id: { $in: validIds } },
        { $set: { departmentId: dept._id } }
      );

      await logActivity({
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        action: 'Assigned Employees',
        entityType: 'Department',
        details: `Assigned ${validIds.length} employee(s) to ${dept.name}.`,
      });

      res.json({ message: `Assigned ${validIds.length} employee(s) to ${dept.name}` });
    }
  );

  // ---------------- ATTENDANCE ----------------

  router.get('/attendance', requireAuth, async (req: AuthedRequest, res) => {
    const date = asSafeString(req.query.date, 20);
    const month = asSafeString(req.query.month, 10); // YYYY-MM
    const status = asSafeString(req.query.status, 20);
    const employeeIdParam = asSafeString(req.query.employeeId, 40);

    const filter: Record<string, unknown> = {};
    if (req.authUser!.role === 'employee') {
      if (!req.authUser!.employeeId) {
        res.json({ records: [] });
        return;
      }
      filter.employeeId = req.authUser!.employeeId;
    } else if (employeeIdParam && isValidObjectId(employeeIdParam)) {
      filter.employeeId = employeeIdParam;
    }

    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      filter.date = date;
    } else if (month && /^\d{4}-\d{2}$/.test(month)) {
      filter.date = { $regex: `^${month}` };
    }

    if (['Present', 'Absent', 'Half Day', 'On Leave'].includes(status)) {
      filter.status = status;
    }

    const records = await Attendance.find(filter)
      .populate({
        path: 'employeeId',
        select: 'employeeCode fullName designation photoUrl departmentId',
        populate: { path: 'departmentId', select: 'name code' },
      })
      .sort({ date: -1, createdAt: -1 })
      .limit(500)
      .lean();

    res.json({ records });
  });

  router.post('/attendance/check-in', requireAuth, async (req: AuthedRequest, res) => {
    const targetEmpId =
      req.authUser!.role === 'employee'
        ? req.authUser!.employeeId
        : isValidObjectId(req.body?.employeeId)
          ? req.body.employeeId
          : req.authUser!.employeeId;

    if (!targetEmpId) {
      res.status(400).json({ error: 'No linked employee profile found for check-in' });
      return;
    }

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const existing = await Attendance.findOne({ employeeId: targetEmpId, date: todayStr });
    if (existing && existing.checkIn) {
      res.status(409).json({ error: `Already checked in today at ${existing.checkIn}` });
      return;
    }

    const status = now.getHours() >= 13 ? 'Half Day' : 'Present';
    const record = await Attendance.findOneAndUpdate(
      { employeeId: targetEmpId, date: todayStr },
      {
        $set: {
          checkIn: timeStr,
          status,
          notes: asSafeString(req.body?.notes, 200),
          markedBy: req.authUser!.id,
        },
      },
      { upsert: true, new: true }
    );

    const emp = await Employee.findById(targetEmpId).select('fullName').lean();
    await logActivity({
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      action: 'Checked In',
      entityType: 'Attendance',
      details: `${emp?.fullName || req.authUser!.name} checked in at ${timeStr} (${status}).`,
    });

    res.json({ record });
  });

  router.post('/attendance/check-out', requireAuth, async (req: AuthedRequest, res) => {
    const targetEmpId =
      req.authUser!.role === 'employee'
        ? req.authUser!.employeeId
        : isValidObjectId(req.body?.employeeId)
          ? req.body.employeeId
          : req.authUser!.employeeId;

    if (!targetEmpId) {
      res.status(400).json({ error: 'No linked employee profile found for check-out' });
      return;
    }

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const record = await Attendance.findOne({ employeeId: targetEmpId, date: todayStr });
    if (!record || !record.checkIn) {
      res.status(400).json({ error: 'You must check in before checking out' });
      return;
    }
    if (record.checkOut) {
      res.status(409).json({ error: `Already checked out today at ${record.checkOut}` });
      return;
    }

    const hours = calcWorkHours(record.checkIn, timeStr);
    record.checkOut = timeStr;
    record.workHours = hours;
    if (hours > 0 && hours < 4.5) {
      record.status = 'Half Day';
    }
    await record.save();

    const emp = await Employee.findById(targetEmpId).select('fullName').lean();
    await logActivity({
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      action: 'Checked Out',
      entityType: 'Attendance',
      details: `${emp?.fullName || req.authUser!.name} checked out at ${timeStr} (${hours}h logged).`,
    });

    res.json({ record });
  });

  router.post(
    '/attendance/mark',
    requireAuth,
    requireRole('super_admin', 'hr_admin'),
    async (req: AuthedRequest, res) => {
      const employeeId = req.body?.employeeId;
      const date = asSafeString(req.body?.date, 20);
      const status = asSafeString(req.body?.status, 20);
      const checkIn = asSafeString(req.body?.checkIn, 10);
      const checkOut = asSafeString(req.body?.checkOut, 10);
      const notes = asSafeString(req.body?.notes, 200);

      if (!isValidObjectId(employeeId) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        res.status(400).json({ error: 'Valid employee and date (YYYY-MM-DD) are required' });
        return;
      }
      if (!['Present', 'Absent', 'Half Day', 'On Leave'].includes(status)) {
        res.status(400).json({ error: 'Invalid attendance status' });
        return;
      }

      const workHours =
        status === 'Absent' || status === 'On Leave'
          ? 0
          : checkIn && checkOut
            ? calcWorkHours(checkIn, checkOut)
            : status === 'Half Day'
              ? 4
              : 8;

      const record = await Attendance.findOneAndUpdate(
        { employeeId, date },
        {
          $set: {
            status,
            checkIn: status === 'Absent' || status === 'On Leave' ? '' : checkIn,
            checkOut: status === 'Absent' || status === 'On Leave' ? '' : checkOut,
            workHours,
            notes,
            markedBy: req.authUser!.id,
          },
        },
        { upsert: true, new: true }
      ).populate({
        path: 'employeeId',
        select: 'employeeCode fullName designation photoUrl departmentId',
        populate: { path: 'departmentId', select: 'name code' },
      });

      res.json({ record });
    }
  );

  router.delete(
    '/attendance/:id',
    requireAuth,
    requireRole('super_admin', 'hr_admin'),
    async (req, res) => {
      const { id } = req.params;
      if (!isValidObjectId(id)) {
        res.status(400).json({ error: 'Invalid attendance ID' });
        return;
      }
      await Attendance.deleteOne({ _id: id });
      res.json({ message: 'Attendance record deleted' });
    }
  );

  // ---------------- LEAVE MANAGEMENT ----------------

  router.get('/leaves', requireAuth, async (req: AuthedRequest, res) => {
    const status = asSafeString(req.query.status, 20);
    const leaveType = asSafeString(req.query.leaveType, 20);

    const filter: Record<string, unknown> = {};
    if (req.authUser!.role === 'employee') {
      if (!req.authUser!.employeeId) {
        res.json({ leaves: [], balances: null });
        return;
      }
      filter.employeeId = req.authUser!.employeeId;
    } else if (isValidObjectId(req.query.employeeId)) {
      filter.employeeId = req.query.employeeId;
    }

    if (['Pending', 'Approved', 'Rejected'].includes(status)) {
      filter.status = status;
    }
    if (['Annual', 'Sick', 'Personal', 'Unpaid'].includes(leaveType)) {
      filter.leaveType = leaveType;
    }

    const leaves = await LeaveRequest.find(filter)
      .populate({
        path: 'employeeId',
        select: 'employeeCode fullName designation photoUrl departmentId leaveBalances',
        populate: { path: 'departmentId', select: 'name code' },
      })
      .populate('reviewedBy', 'name email')
      .sort({ createdAt: -1 })
      .lean();

    let balances = null;
    if (req.authUser!.employeeId) {
      const emp = await Employee.findById(req.authUser!.employeeId).select('leaveBalances').lean();
      balances = emp?.leaveBalances || null;
    }

    res.json({ leaves, balances });
  });

  router.post('/leaves', requireAuth, async (req: AuthedRequest, res) => {
    const targetEmployeeId =
      req.authUser!.role === 'employee'
        ? req.authUser!.employeeId
        : isValidObjectId(req.body?.employeeId)
          ? req.body.employeeId
          : req.authUser!.employeeId;

    if (!targetEmployeeId) {
      res.status(400).json({ error: 'Employee profile is required to submit a leave request' });
      return;
    }

    const leaveType = asSafeString(req.body?.leaveType, 20);
    const startDate = asSafeString(req.body?.startDate, 20);
    const endDate = asSafeString(req.body?.endDate, 20);
    const reason = asSafeString(req.body?.reason, 400);

    if (!['Annual', 'Sick', 'Personal', 'Unpaid'].includes(leaveType)) {
      res.status(400).json({ error: 'Invalid leave type' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      res.status(400).json({ error: 'Valid start and end dates are required' });
      return;
    }
    const days = calcDaysBetween(startDate, endDate);
    if (days <= 0) {
      res.status(400).json({ error: 'End date must be on or after start date' });
      return;
    }
    if (!reason) {
      res.status(400).json({ error: 'Please provide a reason for your leave request' });
      return;
    }

    const employee = await Employee.findById(targetEmployeeId);
    if (!employee) {
      res.status(404).json({ error: 'Employee not found' });
      return;
    }

    if (leaveType === 'Annual' && employee.leaveBalances.annual < days) {
      res.status(400).json({
        error: `Insufficient Annual leave balance (${employee.leaveBalances.annual} days remaining)`,
      });
      return;
    }
    if (leaveType === 'Sick' && employee.leaveBalances.sick < days) {
      res.status(400).json({
        error: `Insufficient Sick leave balance (${employee.leaveBalances.sick} days remaining)`,
      });
      return;
    }
    if (leaveType === 'Personal' && employee.leaveBalances.personal < days) {
      res.status(400).json({
        error: `Insufficient Personal leave balance (${employee.leaveBalances.personal} days remaining)`,
      });
      return;
    }

    const leave = await LeaveRequest.create({
      employeeId: targetEmployeeId,
      leaveType,
      startDate,
      endDate,
      days,
      reason,
      status: 'Pending',
    });

    await logActivity({
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      action: 'Applied for Leave',
      entityType: 'Leave',
      details: `${employee.fullName} requested ${days} day(s) of ${leaveType} leave (${startDate} to ${endDate}).`,
    });

    const populated = await LeaveRequest.findById(leave._id)
      .populate({
        path: 'employeeId',
        select: 'employeeCode fullName designation photoUrl departmentId leaveBalances',
        populate: { path: 'departmentId', select: 'name code' },
      })
      .lean();

    res.status(201).json({ leave: populated });
  });

  router.patch(
    '/leaves/:id/review',
    requireAuth,
    requireRole('super_admin', 'hr_admin'),
    async (req: AuthedRequest, res) => {
      const { id } = req.params;
      if (!isValidObjectId(id)) {
        res.status(400).json({ error: 'Invalid leave request ID' });
        return;
      }

      const decision = asSafeString(req.body?.status, 20);
      const reviewNote = asSafeString(req.body?.reviewNote, 300);
      if (decision !== 'Approved' && decision !== 'Rejected') {
        res.status(400).json({ error: 'Decision must be Approved or Rejected' });
        return;
      }

      const leave = await LeaveRequest.findById(id);
      if (!leave) {
        res.status(404).json({ error: 'Leave request not found' });
        return;
      }
      if (leave.status !== 'Pending') {
        res.status(400).json({ error: `Leave request has already been ${leave.status.toLowerCase()}` });
        return;
      }

      const employee = await Employee.findById(leave.employeeId);
      if (!employee) {
        res.status(404).json({ error: 'Associated employee not found' });
        return;
      }

      if (decision === 'Approved') {
        if (leave.leaveType === 'Annual') {
          employee.leaveBalances.annual = Math.max(0, employee.leaveBalances.annual - leave.days);
        } else if (leave.leaveType === 'Sick') {
          employee.leaveBalances.sick = Math.max(0, employee.leaveBalances.sick - leave.days);
        } else if (leave.leaveType === 'Personal') {
          employee.leaveBalances.personal = Math.max(0, employee.leaveBalances.personal - leave.days);
        }
        await employee.save();

        // Mark attendance dates as On Leave
        const start = new Date(`${leave.startDate}T00:00:00Z`);
        for (let i = 0; i < leave.days; i++) {
          const d = new Date(start);
          d.setUTCDate(d.getUTCDate() + i);
          if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
          const dateStr = d.toISOString().slice(0, 10);
          await Attendance.findOneAndUpdate(
            { employeeId: employee._id, date: dateStr },
            {
              $set: {
                status: 'On Leave',
                checkIn: '',
                checkOut: '',
                workHours: 0,
                notes: `Approved ${leave.leaveType} Leave`,
                markedBy: req.authUser!.id,
              },
            },
            { upsert: true }
          );
        }
      }

      leave.status = decision;
      leave.reviewNote = reviewNote;
      leave.reviewedBy = new mongoose.Types.ObjectId(req.authUser!.id);
      leave.reviewedAt = new Date();
      await leave.save();

      await logActivity({
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        action: `${decision} Leave Request`,
        entityType: 'Leave',
        details: `${decision} ${leave.days}-day ${leave.leaveType} leave for ${employee.fullName}.`,
      });

      const populated = await LeaveRequest.findById(id)
        .populate({
          path: 'employeeId',
          select: 'employeeCode fullName designation photoUrl departmentId leaveBalances',
          populate: { path: 'departmentId', select: 'name code' },
        })
        .populate('reviewedBy', 'name email')
        .lean();

      res.json({ leave: populated });
    }
  );

  router.delete('/leaves/:id', requireAuth, async (req: AuthedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid leave request ID' });
      return;
    }

    const leave = await LeaveRequest.findById(id);
    if (!leave) {
      res.status(404).json({ error: 'Leave request not found' });
      return;
    }

    if (req.authUser!.role === 'employee') {
      if (String(leave.employeeId) !== req.authUser!.employeeId) {
        res.status(403).json({ error: 'You can only cancel your own leave requests' });
        return;
      }
      if (leave.status !== 'Pending') {
        res.status(400).json({ error: 'Only pending leave requests can be cancelled' });
        return;
      }
    }

    await LeaveRequest.deleteOne({ _id: id });
    res.json({ message: 'Leave request removed' });
  });

  // ---------------- PAYROLL ----------------

  router.get('/payroll', requireAuth, async (req: AuthedRequest, res) => {
    const month = asSafeNumber(req.query.month, 0, 0);
    const year = asSafeNumber(req.query.year, 0, 0);
    const paidStatus = asSafeString(req.query.paidStatus, 20);

    const filter: Record<string, unknown> = {};
    if (req.authUser!.role === 'employee') {
      if (!req.authUser!.employeeId) {
        res.json({ records: [] });
        return;
      }
      filter.employeeId = req.authUser!.employeeId;
    } else if (isValidObjectId(req.query.employeeId)) {
      filter.employeeId = req.query.employeeId;
    }

    if (month >= 1 && month <= 12) filter.month = month;
    if (year >= 2000 && year <= 2100) filter.year = year;
    if (['Draft', 'Processed', 'Paid'].includes(paidStatus)) {
      filter.paidStatus = paidStatus;
    }

    const records = await Payroll.find(filter)
      .populate({
        path: 'employeeId',
        select: 'employeeCode fullName email designation photoUrl departmentId joiningDate',
        populate: { path: 'departmentId', select: 'name code' },
      })
      .sort({ year: -1, month: -1, createdAt: -1 })
      .lean();

    res.json({ records });
  });

  router.post(
    '/payroll/generate',
    requireAuth,
    requireRole('super_admin', 'hr_admin'),
    async (req: AuthedRequest, res) => {
      const month = Math.floor(asSafeNumber(req.body?.month, new Date().getUTCMonth() + 1, 1));
      const year = Math.floor(asSafeNumber(req.body?.year, new Date().getUTCFullYear(), 2000));
      const employeeIdFilter = isValidObjectId(req.body?.employeeId) ? req.body.employeeId : null;
      const bonusOverride =
        req.body?.bonusOverride !== undefined && req.body?.bonusOverride !== ''
          ? asSafeNumber(req.body.bonusOverride, 0, 0)
          : null;

      if (month < 1 || month > 12 || year < 2000 || year > 2100) {
        res.status(400).json({ error: 'Valid month (1-12) and year are required' });
        return;
      }

      const empQuery: Record<string, unknown> = { status: 'Active' };
      if (employeeIdFilter) empQuery._id = employeeIdFilter;

      const employees = await Employee.find(empQuery).lean();
      if (employees.length === 0) {
        res.status(400).json({ error: 'No active employees found for payroll generation' });
        return;
      }

      const ym = `${year}-${String(month).padStart(2, '0')}`;
      const attendanceRecords = await Attendance.find({
        date: { $regex: `^${ym}` },
      }).lean();

      const createdOrUpdated: Array<unknown> = [];
      for (const emp of employees) {
        const empAtt = attendanceRecords.filter((a) => String(a.employeeId) === String(emp._id));
        const presentDays =
          empAtt.length > 0
            ? empAtt.reduce((acc, r) => {
                if (r.status === 'Present' || r.status === 'On Leave') return acc + 1;
                if (r.status === 'Half Day') return acc + 0.5;
                return acc;
              }, 0)
            : 22;

        const basicSalary = emp.salary?.basic || 0;
        const allowances = emp.salary?.allowances || 0;
        const deductions = emp.salary?.deductions || 0;
        const bonus = bonusOverride !== null ? bonusOverride : emp.salary?.defaultBonus || 0;
        const netSalary = Math.max(0, basicSalary + allowances + bonus - deductions);
        const payslipNumber = `PAY-${year}${String(month).padStart(2, '0')}-${emp.employeeCode.replace('EMP-', '')}`;

        const doc = await Payroll.findOneAndUpdate(
          { employeeId: emp._id, month, year },
          {
            $set: {
              basicSalary,
              allowances,
              deductions,
              bonus,
              netSalary,
              workingDays: 22,
              presentDays,
              payslipNumber,
              notes: asSafeString(req.body?.notes, 200) || `Monthly payroll for ${ym}`,
            },
            $setOnInsert: {
              paidStatus: 'Processed',
            },
          },
          { upsert: true, new: true }
        );
        createdOrUpdated.push(doc);
      }

      await logActivity({
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        action: 'Generated Payroll',
        entityType: 'Payroll',
        details: `Calculated monthly payroll for ${createdOrUpdated.length} employee(s) for ${ym}.`,
      });

      res.status(201).json({
        count: createdOrUpdated.length,
        message: `Generated payroll for ${createdOrUpdated.length} employee(s)`,
      });
    }
  );

  router.put(
    '/payroll/:id',
    requireAuth,
    requireRole('super_admin', 'hr_admin'),
    async (req: AuthedRequest, res) => {
      const { id } = req.params;
      if (!isValidObjectId(id)) {
        res.status(400).json({ error: 'Invalid payroll ID' });
        return;
      }

      const record = await Payroll.findById(id);
      if (!record) {
        res.status(404).json({ error: 'Payroll record not found' });
        return;
      }

      const basicSalary = asSafeNumber(req.body?.basicSalary, record.basicSalary, 0);
      const allowances = asSafeNumber(req.body?.allowances, record.allowances, 0);
      const deductions = asSafeNumber(req.body?.deductions, record.deductions, 0);
      const bonus = asSafeNumber(req.body?.bonus, record.bonus, 0);
      const netSalary = Math.max(0, basicSalary + allowances + bonus - deductions);

      record.basicSalary = basicSalary;
      record.allowances = allowances;
      record.deductions = deductions;
      record.bonus = bonus;
      record.netSalary = netSalary;
      if (typeof req.body?.notes === 'string') {
        record.notes = asSafeString(req.body.notes, 300);
      }

      await record.save();
      const populated = await Payroll.findById(id)
        .populate({
          path: 'employeeId',
          select: 'employeeCode fullName email designation photoUrl departmentId joiningDate',
          populate: { path: 'departmentId', select: 'name code' },
        })
        .lean();

      res.json({ record: populated });
    }
  );

  router.patch(
    '/payroll/:id/status',
    requireAuth,
    requireRole('super_admin', 'hr_admin'),
    async (req: AuthedRequest, res) => {
      const { id } = req.params;
      if (!isValidObjectId(id)) {
        res.status(400).json({ error: 'Invalid payroll ID' });
        return;
      }

      const status = asSafeString(req.body?.paidStatus, 20);
      if (!['Draft', 'Processed', 'Paid'].includes(status)) {
        res.status(400).json({ error: 'Invalid payroll status' });
        return;
      }

      const record = await Payroll.findById(id).populate('employeeId', 'fullName');
      if (!record) {
        res.status(404).json({ error: 'Payroll record not found' });
        return;
      }

      record.paidStatus = status;
      record.paidAt = status === 'Paid' ? new Date() : null;
      await record.save();

      await logActivity({
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        action: `Marked Payroll ${status}`,
        entityType: 'Payroll',
        details: `Payslip ${record.payslipNumber} marked as ${status}.`,
      });

      res.json({ record });
    }
  );

  router.delete(
    '/payroll/:id',
    requireAuth,
    requireRole('super_admin', 'hr_admin'),
    async (req, res) => {
      const { id } = req.params;
      if (!isValidObjectId(id)) {
        res.status(400).json({ error: 'Invalid payroll ID' });
        return;
      }
      await Payroll.deleteOne({ _id: id });
      res.json({ message: 'Payroll record deleted' });
    }
  );

  // ---------------- REPORTS ----------------

  router.get(
    '/reports/:type',
    requireAuth,
    requireRole('super_admin', 'hr_admin'),
    async (req, res) => {
      const { type } = req.params;
      const departmentId = asSafeString(req.query.departmentId, 40);
      const month = asSafeString(req.query.month, 10); // YYYY-MM
      const status = asSafeString(req.query.status, 30);

      if (type === 'employees') {
        const filter: Record<string, unknown> = {};
        if (departmentId && isValidObjectId(departmentId)) filter.departmentId = departmentId;
        if (status === 'Active' || status === 'Inactive') filter.status = status;

        const rows = await Employee.find(filter)
          .populate('departmentId', 'name code')
          .sort({ employeeCode: 1 })
          .lean();

        res.json({ type, rows });
        return;
      }

      if (type === 'attendance') {
        const filter: Record<string, unknown> = {};
        if (month && /^\d{4}-\d{2}$/.test(month)) {
          filter.date = { $regex: `^${month}` };
        }
        if (['Present', 'Absent', 'Half Day', 'On Leave'].includes(status)) {
          filter.status = status;
        }
        const rows = await Attendance.find(filter)
          .populate({
            path: 'employeeId',
            select: 'employeeCode fullName designation departmentId',
            populate: { path: 'departmentId', select: 'name code' },
          })
          .sort({ date: -1 })
          .limit(1000)
          .lean();

        const filtered =
          departmentId && isValidObjectId(departmentId)
            ? rows.filter((r) => {
                const emp = r.employeeId as { departmentId?: { _id?: unknown } } | null;
                return emp?.departmentId?._id && String(emp.departmentId._id) === departmentId;
              })
            : rows;

        res.json({ type, rows: filtered });
        return;
      }

      if (type === 'leaves') {
        const filter: Record<string, unknown> = {};
        if (['Pending', 'Approved', 'Rejected'].includes(status)) {
          filter.status = status;
        }
        const rows = await LeaveRequest.find(filter)
          .populate({
            path: 'employeeId',
            select: 'employeeCode fullName designation departmentId',
            populate: { path: 'departmentId', select: 'name code' },
          })
          .sort({ createdAt: -1 })
          .lean();
        res.json({ type, rows });
        return;
      }

      if (type === 'departments') {
        const [departments, employees] = await Promise.all([
          Department.find().populate('managerId', 'fullName employeeCode').sort({ name: 1 }).lean(),
          Employee.find().select('departmentId status salary').lean(),
        ]);
        const rows = departments.map((d) => {
          const emps = employees.filter((e) => String(e.departmentId) === String(d._id));
          const active = emps.filter((e) => e.status === 'Active');
          const monthlyPayroll = active.reduce(
            (sum, e) => sum + (e.salary?.basic || 0) + (e.salary?.allowances || 0),
            0
          );
          return {
            _id: d._id,
            code: d.code,
            name: d.name,
            location: d.location,
            manager: (d.managerId as { fullName?: string } | null)?.fullName || 'Unassigned',
            totalEmployees: emps.length,
            activeEmployees: active.length,
            budget: d.budget,
            monthlyPayroll,
          };
        });
        res.json({ type, rows });
        return;
      }

      if (type === 'payroll') {
        const filter: Record<string, unknown> = {};
        if (month && /^\d{4}-\d{2}$/.test(month)) {
          const [y, m] = month.split('-').map(Number);
          filter.year = y;
          filter.month = m;
        }
        if (['Draft', 'Processed', 'Paid'].includes(status)) {
          filter.paidStatus = status;
        }
        const rows = await Payroll.find(filter)
          .populate({
            path: 'employeeId',
            select: 'employeeCode fullName designation departmentId',
            populate: { path: 'departmentId', select: 'name code' },
          })
          .sort({ year: -1, month: -1 })
          .lean();
        res.json({ type, rows });
        return;
      }

      res.status(400).json({ error: 'Unknown report type' });
    }
  );

  return router;
}
