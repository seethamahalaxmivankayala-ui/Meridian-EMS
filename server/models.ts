import mongoose, { Schema } from 'mongoose';

export type UserRole = 'super_admin' | 'hr_admin' | 'employee';

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      enum: ['super_admin', 'hr_admin', 'employee'],
      default: 'employee',
      required: true,
    },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
    avatarUrl: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const departmentSchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: { type: String, default: '', trim: true },
    managerId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
    budget: { type: Number, default: 0, min: 0 },
    location: { type: String, default: 'Headquarters', trim: true },
  },
  { timestamps: true }
);

const employeeSchema = new Schema(
  {
    employeeCode: { type: String, required: true, unique: true, trim: true },
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, default: '', trim: true },
    address: { type: String, default: '', trim: true },
    city: { type: String, default: '', trim: true },
    country: { type: String, default: 'United States', trim: true },
    dateOfBirth: { type: String, default: '' },
    gender: { type: String, enum: ['Female', 'Male', 'Non-Binary', 'Prefer not to say'], default: 'Prefer not to say' },
    emergencyContactName: { type: String, default: '', trim: true },
    emergencyContactPhone: { type: String, default: '', trim: true },
    photoUrl: { type: String, default: '' },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
    designation: { type: String, required: true, trim: true },
    employmentType: {
      type: String,
      enum: ['Full-Time', 'Part-Time', 'Contract'],
      default: 'Full-Time',
    },
    joiningDate: { type: Date, required: true },
    status: {
      type: String,
      enum: ['Active', 'Inactive'],
      default: 'Active',
    },
    workLocation: { type: String, default: 'New York HQ', trim: true },
    role: {
      type: String,
      enum: ['super_admin', 'hr_admin', 'employee'],
      default: 'employee',
    },
    salary: {
      basic: { type: Number, required: true, min: 0 },
      allowances: { type: Number, default: 0, min: 0 },
      deductions: { type: Number, default: 0, min: 0 },
      defaultBonus: { type: Number, default: 0, min: 0 },
      currency: { type: String, default: 'USD' },
    },
    leaveBalances: {
      annual: { type: Number, default: 18, min: 0 },
      sick: { type: Number, default: 10, min: 0 },
      personal: { type: Number, default: 5, min: 0 },
    },
  },
  { timestamps: true }
);

const attendanceSchema = new Schema(
  {
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    date: { type: String, required: true }, // YYYY-MM-DD
    checkIn: { type: String, default: '' }, // HH:mm
    checkOut: { type: String, default: '' }, // HH:mm
    status: {
      type: String,
      enum: ['Present', 'Absent', 'Half Day', 'On Leave'],
      required: true,
    },
    workHours: { type: Number, default: 0, min: 0 },
    notes: { type: String, default: '', trim: true },
    markedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);
attendanceSchema.index({ employeeId: 1, date: 1 }, { unique: true });

const leaveRequestSchema = new Schema(
  {
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    leaveType: {
      type: String,
      enum: ['Annual', 'Sick', 'Personal', 'Unpaid'],
      required: true,
    },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    days: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected'],
      default: 'Pending',
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewNote: { type: String, default: '', trim: true },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const payrollSchema = new Schema(
  {
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true, min: 2000, max: 2100 },
    basicSalary: { type: Number, required: true, min: 0 },
    allowances: { type: Number, default: 0, min: 0 },
    deductions: { type: Number, default: 0, min: 0 },
    bonus: { type: Number, default: 0, min: 0 },
    netSalary: { type: Number, required: true, min: 0 },
    workingDays: { type: Number, default: 22, min: 0 },
    presentDays: { type: Number, default: 22, min: 0 },
    paidStatus: {
      type: String,
      enum: ['Draft', 'Processed', 'Paid'],
      default: 'Processed',
    },
    paidAt: { type: Date, default: null },
    payslipNumber: { type: String, required: true, unique: true },
    notes: { type: String, default: '', trim: true },
  },
  { timestamps: true }
);
payrollSchema.index({ employeeId: 1, month: 1, year: 1 }, { unique: true });

const activityLogSchema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorName: { type: String, required: true },
    action: { type: String, required: true },
    entityType: {
      type: String,
      enum: ['Employee', 'Department', 'Attendance', 'Leave', 'Payroll', 'Auth'],
      required: true,
    },
    details: { type: String, required: true },
  },
  { timestamps: true }
);

export const User = mongoose.models.User || mongoose.model('User', userSchema);
export const Department = mongoose.models.Department || mongoose.model('Department', departmentSchema);
export const Employee = mongoose.models.Employee || mongoose.model('Employee', employeeSchema);
export const Attendance = mongoose.models.Attendance || mongoose.model('Attendance', attendanceSchema);
export const LeaveRequest = mongoose.models.LeaveRequest || mongoose.model('LeaveRequest', leaveRequestSchema);
export const Payroll = mongoose.models.Payroll || mongoose.model('Payroll', payrollSchema);
export const ActivityLog = mongoose.models.ActivityLog || mongoose.model('ActivityLog', activityLogSchema);
