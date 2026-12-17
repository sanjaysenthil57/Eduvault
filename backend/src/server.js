import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { registerExpandedModules } from './modules_m10_m15.js';

dotenv.config();
const app = express();
const allowedOrigins = new Set([
  ...(process.env.CLIENT_URL || 'http://localhost:5173').split(',').map(v => v.trim()).filter(Boolean),
  'http://localhost:5173',
  'http://127.0.0.1:5173'
]);
app.use(cors({
  origin: (origin, cb) => {
    if (
      !origin ||
      allowedOrigins.has(origin) ||
      /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/i.test(origin)
    ) {
      return cb(null, true);
    }
    return cb(new Error('Not allowed by CORS'));
  }
}));
app.use(express.json());
const uploadDir = path.resolve('uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, uploadDir),
  filename: (_, file, cb) => cb(null, `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`)
});
const upload = multer({ storage, limits: { fileSize: 20 * 1024 * 1024 } });

const normalizeEmail = value => String(value || '').trim().toLowerCase();
const isValidLowercaseEmail = value => /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(String(value || '').trim());
const normalizeRegisterNumber = value => String(value || '').trim().toUpperCase();
const normalizeSubject = value => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hodEmail = () => normalizeEmail(process.env.HOD_EMAIL);
const adminEmail = () => normalizeEmail(process.env.ADMIN_EMAIL);

const userSchema = new mongoose.Schema({
  name: { type: String, required: true }, email: { type: String, unique: true, required: true, trim: true, lowercase: true },
  password: { type: String, required: true }, role: { type: String, enum: ['student', 'staff', 'scooter', 'hod', 'admin'], required: true },
  isActive: { type: Boolean, default: true },
  registerNumber: { type: String, trim: true, uppercase: true }, department: { type: String, default: 'MCA' }, className: String, semester: String, academicYear: String, photo: { type: String, default: '' },
  subject: { type: String, trim: true }, subjectKey: String,
  preferences: { emailNotifications: { type: Boolean, default: true }, analyticsConsent: { type: Boolean, default: true } }
}, { timestamps: true });
userSchema.index({ registerNumber: 1 }, {
  unique: true,
  partialFilterExpression: { role: 'student', registerNumber: { $type: 'string' } }
});
userSchema.index({ subjectKey: 1 }, {
  unique: true,
  partialFilterExpression: { role: 'scooter', subjectKey: { $type: 'string' } }
});
const User = mongoose.model('User', userSchema);

const Material = mongoose.model('Material', new mongoose.Schema({
  title: { type: String, required: true }, description: String, subject: { type: String, required: true }, subjectKey: String,
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicRecord' }, className: String, scrutinizerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  semester: String, unit: String, category: { type: String, enum: ['study-material', 'question-paper', 'answer-paper', 'marks'], required: true },
  examType: String, academicYear: String, fileName: String, filePath: String, mimeType: String,
  marksData: [{ studentId: String, studentName: String, rollNo: String, score: Number, total: Number }],
  uploader: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  status: { type: String, enum: ['draft', 'pending-admin', 'admin-rejected', 'admin-correction', 'pending-assignment', 'pending-scooter', 'scooter-rejected', 'scooter-verified', 'pending-hod', 'hod-rejected', 'published'], default: 'pending-admin' },
  adminStatus: { type: String, enum: ['pending', 'approved', 'rejected', 'correction-required'] },
  adminNote: String, adminReviewedBy: String, scooterNote: String, hodNote: String, scooterReviewedBy: String, hodReviewedBy: String,
  version: { type: Number, default: 1 },
  versionHistory: [{
    version: Number, title: String, description: String, unit: String,
    fileName: String, filePath: String, mimeType: String,
    updatedBy: String, changeNote: String, statusAtArchive: String, createdAt: Date
  }],
  qrToken: { type: String, unique: true, sparse: true },
  publishedAt: Date
}, { timestamps: true }));
const AcademicRecord = mongoose.model('AcademicRecord', new mongoose.Schema({
  kind: { type: String, enum: ['department', 'class', 'semester', 'subject', 'allocation', 'syllabus'], required: true },
  name: { type: String, required: true, trim: true }, department: String, className: String, semester: String,
  academicYear: String, subject: String,
  facultyId: mongoose.Schema.Types.ObjectId,
  facultyIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  scrutinizerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  topics: [String], description: String, fileName: String, filePath: String, mimeType: String
}, { timestamps: true }));
const AuditLog = mongoose.model('AuditLog', new mongoose.Schema({ actor: String, actorEmail: String, actorRole: String, action: String, targetType: String, targetId: String, details: String }, { timestamps: true }));
const Notification = mongoose.model('Notification', new mongoose.Schema({
  title: { type: String, required: true, trim: true }, message: { type: String, required: true, trim: true },
  targetAudience: { type: String, enum: ['all', 'student', 'staff', 'scooter', 'admin', 'hod'], required: true },
  notificationType: { type: String, enum: ['general', 'academic', 'approval', 'important'], default: 'general' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, targetUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, isActive: { type: Boolean, default: true },
  readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  dismissedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }]
}, { timestamps: true }));
const audit = (user, action, targetType, targetId, details = '') => AuditLog.create({ actor: user.name, actorEmail: user.email, actorRole: user.role, action, targetType, targetId: String(targetId || ''), details });

const auth = (req, res, next) => {
  let claims;
  try {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    claims = jwt.verify(token, process.env.JWT_SECRET || 'dev_secret_change_me');
  } catch { res.status(401).json({ message: 'Please login again.' }); }
  if (!claims) return;
  User.findById(claims.id).select('name email role subject subjectKey registerNumber department className semester academicYear isActive').then(user => {
    if (!user) return res.status(401).json({ message: 'Please login again.' });
    if (user.isActive === false) return res.status(403).json({ message: 'This account is deactivated. Contact an Admin.' });
    if (user.role === 'hod' && normalizeEmail(user.email) !== hodEmail()) {
      return res.status(403).json({ message: 'This HOD account is not authorized.' });
    }
    req.user = {
      id: user._id.toString(), name: user.name, email: user.email,
      role: user.role, subject: user.subject, registerNumber: user.registerNumber, department: user.department, className: user.className, semester: user.semester, academicYear: user.academicYear,
      subjectKey: user.subjectKey || normalizeSubject(user.subject), isActive: user.isActive !== false
    };
    next();
  }).catch(next);
};
const roles = (...allowed) => (req, res, next) => allowed.includes(req.user.role) ? next() : res.status(403).json({ message: 'Permission denied.' });
const canAccessMaterial = async (user, item) => {
  if (user.role === 'hod' || user.role === 'admin') return true;
  if (user.role === 'student') return item.status === 'published';
  if (user.role === 'staff') return (item.uploader?._id || item.uploader)?.toString() === user.id;
  if (user.role === 'scooter') {
    if (item.scrutinizerId?.toString() === user.id) return true;
    if (Boolean(user.subjectKey) && normalizeSubject(item.subject) === user.subjectKey) return true;
    return Boolean(await AcademicRecord.exists({
      kind: 'allocation',
      scrutinizerId: user.id,
      subject: new RegExp(`^${escapeRegex(String(item.subject || '').trim())}$`, 'i')
    }));
  }
  return false;
};

app.get('/api/health', (_, res) => res.json({ status: 'ok', service: 'MCA EduVault API' }));
app.get('/api/users/me', auth, async (req, res, next) => { try { const user = await User.findById(req.user.id).select('name email role registerNumber department subject photo preferences'); res.json(user); } catch (e) { next(e); } });
app.put('/api/users/me', auth, async (req, res, next) => { try { const user = await User.findById(req.user.id); if (!user) return res.status(404).json({ message: 'Account not found' }); const { name, currentPassword, newPassword, preferences } = req.body; if (typeof name === 'string') { if (!name.trim()) return res.status(400).json({ message: 'Name cannot be empty' }); user.name = name.trim(); } if (preferences && typeof preferences.emailNotifications === 'boolean') user.preferences.emailNotifications = preferences.emailNotifications; if (preferences && typeof preferences.analyticsConsent === 'boolean') user.preferences.analyticsConsent = preferences.analyticsConsent; if (newPassword !== undefined && newPassword !== '') { if (typeof currentPassword !== 'string' || !await bcrypt.compare(currentPassword, user.password)) return res.status(401).json({ message: 'Current password is incorrect' }); if (typeof newPassword !== 'string' || newPassword.length < 8) return res.status(400).json({ message: 'New password must contain at least 8 characters' }); user.password = await bcrypt.hash(newPassword, 10); } await user.save(); res.json({ id: user._id.toString(), name: user.name, email: user.email, role: user.role, registerNumber: user.registerNumber, department: user.department, subject: user.subject, photo: user.photo, preferences: user.preferences }); } catch (e) { next(e); } });
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password, role: requestedRole, subject, registerNumber, department, className, semester, academicYear } = req.body;
    const normalizedEmail = normalizeEmail(email);
    const normalizedRegisterNumber = normalizeRegisterNumber(registerNumber);
    if (typeof name !== 'string' || !name.trim() || !normalizedEmail || typeof password !== 'string' || !password) {
      return res.status(400).json({ message: 'Name, email and password are required' });
    }
    if (!isValidLowercaseEmail(email)) {
      return res.status(400).json({ message: 'Email ID must contain only lowercase letters and numbers (no capital letters)' });
    }
    const role = normalizedEmail === adminEmail() ? 'admin' : normalizedEmail === hodEmail() ? 'hod' : requestedRole;
    if (!['student', 'staff', 'scooter', 'hod', 'admin'].includes(role) || (role === 'hod' && normalizedEmail !== hodEmail()) || (role === 'admin' && normalizedEmail !== adminEmail())) {
      return res.status(400).json({ message: 'Choose Student, Staff or Scrutinize Reviewer' });
    }
    if (role === 'student' && !normalizedRegisterNumber) return res.status(400).json({ message: 'Student register number is required' });
    const normalizedSubject = typeof subject === 'string' ? subject.trim().replace(/\s+/g, ' ') : '';
    if (role === 'scooter' && !normalizedSubject) return res.status(400).json({ message: 'A subject is required for Scrutinize accounts' });
    const hash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name: name.trim(), email: normalizedEmail, password: hash, role,
      department: department || 'MCA', className, semester, academicYear,
      ...(role === 'student' ? { registerNumber: normalizedRegisterNumber } : {}),
      ...(role === 'scooter' ? { subject: normalizedSubject, subjectKey: normalizeSubject(normalizedSubject) } : {})
    });
    await audit(user, 'register', 'user', user._id, `New ${user.role} account registered`);
    const token = jwt.sign({ id: user._id, name: user.name, email: user.email, role: user.role }, process.env.JWT_SECRET || 'dev_secret_change_me', { expiresIn: '7d' });
    res.status(201).json({ token, user: { id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({
      message: e.keyPattern?.email && normalizeEmail(e.keyValue?.email) === adminEmail()
        ? 'This Admin email already has an account. Choose Faculty Login and sign in with its existing password.'
        : e.keyPattern?.subjectKey
          ? 'A Scrutinize reviewer is already assigned to this subject.'
          : e.keyPattern?.registerNumber
            ? 'This student register number is already registered.'
            : 'Email already exists'
    });
    res.status(400).json({ message: e.message });
  }
});
app.post('/api/auth/login', async (req, res) => {
  if (!isValidLowercaseEmail(req.body.email)) return res.status(400).json({ message: 'Email ID must contain only lowercase letters and numbers (no capital letters)' });
  const email = normalizeEmail(req.body.email);
  const registrationNumber = normalizeRegisterNumber(req.body.registerNumber);
  const user = await User.findOne({ email }) || await User.findOne({ email: { $regex: `^${escapeRegex(email)}$`, $options: 'i' } });
  if (!user || !(await bcrypt.compare(req.body.password, user.password))) return res.status(401).json({ message: 'Invalid email or password' });
  if (user.isActive === false) return res.status(403).json({ message: 'This account is deactivated. Contact an Admin.' });
  if (user.role === 'student') {
    if (!registrationNumber) return res.status(400).json({ message: 'Student register number is required' });
    if (user.registerNumber && user.registerNumber !== registrationNumber) return res.status(401).json({ message: 'Invalid email or password' });
    if (!user.registerNumber) {
      try {
        const existingStudent = await User.findOne({ role: 'student', registerNumber: registrationNumber }).select('_id');
        if (existingStudent) return res.status(409).json({ message: 'This register number is already linked to another student' });
        user.registerNumber = registrationNumber;
        await user.save();
      } catch (error) {
        if (error.code === 11000) return res.status(409).json({ message: 'This register number is already linked to another student' });
        return res.status(500).json({ message: 'Unable to save student register number' });
      }
    }
  }
  const configuredHodEmail = hodEmail();
  if ((user.role === 'hod' && email !== configuredHodEmail) || (user.role === 'admin' && email !== adminEmail())) return res.status(401).json({ message: 'Invalid email or password' });
  if (email === configuredHodEmail && user.role !== 'hod') {
    user.role = 'hod';
    await user.save();
  }
  if (email === adminEmail() && user.role !== 'admin') {
    user.role = 'admin';
    await user.save();
  }
  await audit(user, 'login', 'session', user._id, 'Signed in');
  const token = jwt.sign({ id: user._id, name: user.name, email: user.email, role: user.role }, process.env.JWT_SECRET || 'dev_secret_change_me', { expiresIn: '7d' });
  res.json({ token, user: { id: user._id, name: user.name, email: user.email, role: user.role } });
});
app.post('/api/auth/logout', auth, async (req, res, next) => { try { await audit(req.user, 'logout', 'session', req.user.id, 'Signed out'); res.json({ message: 'Signed out' }); } catch (error) { next(error); } });
app.get('/api/users/staff', auth, roles('student', 'staff', 'scooter', 'hod'), async (req, res, next) => {
  try {
    const fields = req.user.role === 'student' ? 'name photo' : 'name email photo';
    const [staff, allocations] = await Promise.all([
      User.find({ role: 'staff' }).select(fields).sort({ name: 1 }),
      AcademicRecord.find({ kind: 'allocation' }).select('subject className facultyId facultyIds')
    ]);
    const subjectsByStaff = new Map();
    const assignmentsByStaff = new Map();
    for (const alloc of allocations) {
      if (!alloc.subject) continue;
      const ids = new Set([
        ...(Array.isArray(alloc.facultyIds) ? alloc.facultyIds.map(id => id.toString()) : []),
        ...(alloc.facultyId ? [alloc.facultyId.toString()] : [])
      ]);
      for (const id of ids) {
        if (!subjectsByStaff.has(id)) subjectsByStaff.set(id, new Set());
        subjectsByStaff.get(id).add(alloc.subject);
        if (!assignmentsByStaff.has(id)) assignmentsByStaff.set(id, []);
        const list = assignmentsByStaff.get(id);
        const className = String(alloc.className || '').trim();
        if (!list.some(a => a.subject.toLowerCase() === alloc.subject.trim().toLowerCase() && a.className.toLowerCase() === className.toLowerCase())) {
          list.push({ subject: alloc.subject.trim(), className });
        }
      }
    }
    res.json(staff.map(member => ({
      ...member.toObject(),
      subjects: [...(subjectsByStaff.get(member._id.toString()) || [])],
      assignments: assignmentsByStaff.get(member._id.toString()) || []
    })));
  } catch (error) {
    next(error);
  }
});
app.get('/api/users/students', auth, roles('staff'), async (req, res, next) => {
  try {
    const students = await User.find({
      role: 'student',
      registerNumber: { $type: 'string', $ne: '' }
    }).select('name registerNumber').sort({ registerNumber: 1 });
    res.json(students.map(student => ({
      id: student._id.toString(),
      name: student.name,
      registerNumber: student.registerNumber
    })));
  } catch (error) {
    next(error);
  }
});
app.get('/api/materials/:id/file', auth, async (req, res, next) => {
  try {
    const item = await Material.findById(req.params.id);
    if (!item) return res.status(404).json({ message: 'Material not found' });
    if (!(await canAccessMaterial(req.user, item))) return res.status(403).json({ message: 'Permission denied.' });
    const fileName = path.basename(item.filePath || '');
    if (!fileName) return res.status(404).json({ message: 'File not found' });
    const filePath = path.join(uploadDir, fileName);
    res.download(filePath, path.basename(item.fileName || fileName), error => {
      if (error && !res.headersSent) next(error);
    });
  } catch (error) { next(error); }
});
app.get('/api/users/managed', auth, roles('hod', 'admin'), async (req, res, next) => {
  try {
    const users = await User.find({ role: { $in: ['staff', 'scooter'] } }).select('name email role subject').sort({ role: 1, name: 1 });
    res.json(users.map(user => ({ id: user._id.toString(), name: user.name, email: user.email, role: user.role, subject: user.subject })));
  } catch (error) { next(error); }
});
app.put('/api/users/managed/:id', auth, roles('hod', 'admin'), async (req, res, next) => {
  const subject = typeof req.body.subject === 'string' ? req.body.subject.trim().replace(/\s+/g, ' ') : '';
  if (!subject) return res.status(400).json({ message: 'A subject is required' });
  try {
    const user = await User.findById(req.params.id);
    if (!user || user.role !== 'scooter') return res.status(404).json({ message: 'Scrutinize account not found' });
    user.subject = subject;
    user.subjectKey = normalizeSubject(subject);
    await user.save();
    res.json({ id: user._id.toString(), name: user.name, email: user.email, role: user.role, subject: user.subject });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'A Scrutinize reviewer is already assigned to this subject.' });
    next(error);
  }
});
const publicUser = user => ({ id: user._id.toString(), name: user.name, email: user.email, role: user.role, isActive: user.isActive !== false, registerNumber: user.registerNumber, department: user.department, className: user.className, semester: user.semester, academicYear: user.academicYear, subject: user.subject, createdAt: user.createdAt });
const allocationScope = body => ({
  academicYear: String(body.academicYear || '').trim(),
  semester: String(body.semester || '').trim(),
  department: String(body.department || 'MCA').trim(),
  className: String(body.className || (body.allocationType === 'scrutinizer' ? '*' : '')).trim(),
  subject: String(body.subject || '').trim()
});
const allocationKey = scope => [
  scope.academicYear.toLowerCase(),
  scope.semester.toLowerCase(),
  scope.department.toLowerCase(),
  scope.className.toLowerCase(),
  normalizeSubject(scope.subject)
].join('|');
const allocationQuery = scope => ({
  kind: 'allocation',
  academicYear: new RegExp(`^${escapeRegex(scope.academicYear)}$`, 'i'),
  semester: new RegExp(`^${escapeRegex(scope.semester)}$`, 'i'),
  department: new RegExp(`^${escapeRegex(scope.department)}$`, 'i'),
  className: new RegExp(`^${escapeRegex(scope.className)}$`, 'i'),
  subject: new RegExp(`^${escapeRegex(scope.subject)}$`, 'i')
});
const populateAllocation = query => query
  .populate('facultyIds', 'name email department')
  .populate('scrutinizerId', 'name email subject');
const validateAllocation = async (body, excludingId) => {
  const scope = allocationScope(body);
  if (!scope.academicYear || !scope.semester || !scope.subject || (body.allocationType !== 'scrutinizer' && !scope.className)) {
    throw Object.assign(new Error('Academic year, semester, subject, and Faculty class section are required'), { status: 400 });
  }
  const facultyIds = [...new Set(Array.isArray(body.facultyIds) ? body.facultyIds : body.facultyId ? [body.facultyId] : [])]
    .map(String);
  if (!facultyIds.length && !body.scrutinizerId) throw Object.assign(new Error('Select Faculty members or a Scrutinizer'), { status: 400 });
  if (facultyIds.some(id => !mongoose.isValidObjectId(id))) throw Object.assign(new Error('A selected faculty member is invalid'), { status: 400 });
  if (body.scrutinizerId && !mongoose.isValidObjectId(body.scrutinizerId)) throw Object.assign(new Error('Select a valid Scrutinizer'), { status: 400 });
  const duplicateQuery = body.allocationType === 'scrutinizer'
    ? { kind: 'allocation', scrutinizerId: { $exists: true, $ne: null }, academicYear: new RegExp(`^${escapeRegex(scope.academicYear)}$`, 'i'), semester: new RegExp(`^${escapeRegex(scope.semester)}$`, 'i'), subject: new RegExp(`^${escapeRegex(scope.subject)}$`, 'i') }
    : allocationQuery(scope);
  const [faculty, scrutinizer, duplicate] = await Promise.all([
    User.find({ _id: { $in: facultyIds }, role: 'staff' }).select('_id'),
    body.scrutinizerId ? User.findOne({ _id: body.scrutinizerId, role: { $in: ['scooter', 'staff'] }, isActive: { $ne: false } }) : null,
    AcademicRecord.findOne({ ...duplicateQuery, ...(!excludingId ? {} : { _id: { $ne: excludingId } }) })
  ]);
  if (faculty.length !== facultyIds.length) throw Object.assign(new Error('Every selected faculty member must be a Faculty account'), { status: 400 });
  if (body.scrutinizerId && !scrutinizer) throw Object.assign(new Error('The selected Faculty or Scrutinizer account is invalid'), { status: 400 });
  if (duplicate) throw Object.assign(new Error(body.allocationType === 'scrutinizer' ? 'A Scrutinizer is already assigned to this subject, academic year, and semester' : 'An allocation already exists for this academic year, semester, department, class, and subject'), { status: 409 });
  if (scrutinizer && scrutinizer.role === 'staff') {
    scrutinizer.role = 'scooter';
    scrutinizer.subject = scope.subject;
    const key = normalizeSubject(scope.subject);
    const keyTaken = await User.exists({ subjectKey: key, _id: { $ne: scrutinizer._id } });
    if (!keyTaken) scrutinizer.subjectKey = key;
    await scrutinizer.save();
  }
  return {
    ...scope,
    name: `${scope.subject} - ${scope.department} ${scope.className} - Semester ${scope.semester} (${scope.academicYear})`,
    facultyId: facultyIds[0] || undefined,
    facultyIds,
    scrutinizerId: body.scrutinizerId || undefined,
    description: `Allocation key: ${allocationKey(scope)}`
  };
};
const assignPendingMaterialsForScrutinizer = async (record, actorId) => {
  if (!record?.scrutinizerId) return;
  const pending = await Material.find({
    status: { $in: ['pending-assignment', 'pending-scooter'] },
    scrutinizerId: { $ne: record.scrutinizerId },
    subject: new RegExp(`^${escapeRegex(record.subject)}$`, 'i'),
    academicYear: new RegExp(`^${escapeRegex(record.academicYear)}$`, 'i'),
    semester: new RegExp(`^${escapeRegex(record.semester)}$`, 'i')
  });
  if (!pending.length) return;
  await Material.updateMany(
    { _id: { $in: pending.map(item => item._id) } },
    { $set: { scrutinizerId: record.scrutinizerId, status: 'pending-scooter' } }
  );
  await Notification.insertMany(pending.map(item => ({
    title: 'Document pending review',
    message: `${item.title} · ${item.subject}${item.className ? ` · Section ${item.className}` : ''}`,
    targetAudience: 'scooter',
    notificationType: 'approval',
    createdBy: actorId,
    targetUser: record.scrutinizerId
  })));
};
app.get('/api/admin/summary', auth, roles('admin'), async (_req, res, next) => {
  try { const [users, departments, classes, subjects, faculty, scrutinizers, students, allocations, materials, pending, approved, rejected] = await Promise.all([User.countDocuments(), AcademicRecord.countDocuments({ kind: 'department' }), AcademicRecord.countDocuments({ kind: 'class' }), AcademicRecord.countDocuments({ kind: 'subject' }), User.countDocuments({ role: 'staff' }), User.countDocuments({ role: 'scooter' }), User.countDocuments({ role: 'student' }), AcademicRecord.countDocuments({ kind: 'allocation' }), Material.countDocuments(), Material.countDocuments({ status: { $in: ['pending-admin', 'admin-correction', 'pending-scooter', 'pending-hod', 'pending-assignment'] } }), Material.countDocuments({ status: { $in: ['scooter-verified', 'pending-hod', 'published'] } }), Material.countDocuments({ status: { $in: ['admin-rejected', 'scooter-rejected', 'hod-rejected'] } })]); res.json({ users, departments, classes, subjects, faculty, scrutinizers, students, allocations, materials, pending, approved, rejected }); } catch (e) { next(e); }
});
app.get('/api/admin/users', auth, roles('admin'), async (_req, res, next) => { try { res.json((await User.find().select('-password').sort({ createdAt: -1 })).map(publicUser)); } catch (e) { next(e); } });
app.post('/api/admin/users', auth, roles('admin'), async (req, res, next) => { try { const { name, email, password, role, registerNumber, department, subject } = req.body; if (!isValidLowercaseEmail(email)) return res.status(400).json({ message: 'Email ID must contain only lowercase letters and numbers (no capital letters)' }); const normalizedEmail = normalizeEmail(email); if (!name?.trim() || !normalizedEmail || !password || password.length < 8 || !['student', 'staff', 'scooter', 'hod', 'admin'].includes(role)) return res.status(400).json({ message: 'Name, valid email, password (8+ characters), and role are required' }); if (role === 'hod' && normalizedEmail !== hodEmail()) return res.status(400).json({ message: 'HOD email must match configured HOD_EMAIL' }); if (role === 'admin' && normalizedEmail !== adminEmail()) return res.status(400).json({ message: 'Admin email must match configured ADMIN_EMAIL' }); if (role === 'student' && !normalizeRegisterNumber(registerNumber)) return res.status(400).json({ message: 'Student register number is required' }); const user = await User.create({ name: name.trim(), email: normalizedEmail, password: await bcrypt.hash(password, 10), role, department: department || 'MCA', ...(role === 'student' ? { registerNumber: normalizeRegisterNumber(registerNumber) } : {}), ...(role === 'scooter' ? { subject, subjectKey: normalizeSubject(subject) } : {}) }); await audit(req.user, 'create', 'user', user._id, `${role}: ${normalizedEmail}`); res.status(201).json(publicUser(user)); } catch (e) { if (e.code === 11000) return res.status(409).json({ message: 'Email, register number, or scrutinizer subject already exists' }); next(e); } });
app.put('/api/admin/users/:id', auth, roles('admin'), async (req, res, next) => { try { const user = await User.findById(req.params.id); if (!user) return res.status(404).json({ message: 'User not found' }); const { name, email, role, registerNumber, department, subject, password, isActive } = req.body; if (email !== undefined && !isValidLowercaseEmail(email)) return res.status(400).json({ message: 'Email ID must contain only lowercase letters and numbers (no capital letters)' }); if (role && !['student', 'staff', 'scooter', 'hod', 'admin'].includes(role)) return res.status(400).json({ message: 'Invalid role' }); const nextEmail = normalizeEmail(email ?? user.email); const nextRole = role || user.role; if (nextRole === 'hod' && nextEmail !== hodEmail()) return res.status(400).json({ message: 'HOD email must match configured HOD_EMAIL' }); if (nextRole === 'admin' && nextEmail !== adminEmail()) return res.status(400).json({ message: 'Admin email must match configured ADMIN_EMAIL' }); if (name !== undefined) user.name = String(name).trim(); user.email = nextEmail; user.role = nextRole; if (department !== undefined) user.department = department; if (registerNumber !== undefined) user.registerNumber = normalizeRegisterNumber(registerNumber); if (subject !== undefined) { user.subject = subject; user.subjectKey = normalizeSubject(subject); } if (typeof isActive === 'boolean') { if (user._id.toString() === req.user.id && !isActive) return res.status(400).json({ message: 'You cannot deactivate your own account' }); if (!isActive && (user.email === hodEmail() || user.email === adminEmail())) return res.status(400).json({ message: 'Configured HOD and primary Admin accounts cannot be deactivated here' }); user.isActive = isActive; } if (password) { if (password.length < 8) return res.status(400).json({ message: 'Password must contain at least 8 characters' }); user.password = await bcrypt.hash(password, 10); } await user.save(); await audit(req.user, isActive === undefined ? 'update' : isActive ? 'activate' : 'deactivate', 'user', user._id, `role=${user.role}`); res.json(publicUser(user)); } catch (e) { if (e.code === 11000) return res.status(409).json({ message: 'Email, register number, or scrutinizer subject already exists' }); next(e); } });
app.delete('/api/admin/users/:id', auth, roles('admin'), async (req, res, next) => { try { if (req.params.id === req.user.id) return res.status(400).json({ message: 'You cannot delete your own Admin account' }); const user = await User.findById(req.params.id); if (!user) return res.status(404).json({ message: 'User not found' }); if (user.email === hodEmail() || user.email === adminEmail()) return res.status(400).json({ message: 'Configured HOD and primary Admin accounts cannot be deleted here' }); await User.deleteOne({ _id: user._id }); await audit(req.user, 'delete', 'user', user._id, `${user.role}: ${user.email}`); res.json({ message: 'User deleted' }); } catch (e) { next(e); } });
app.get('/api/admin/academic/:kind', auth, roles('admin'), async (req, res, next) => { try { if (!['department', 'class', 'semester', 'subject', 'allocation', 'syllabus'].includes(req.params.kind)) return res.status(404).json({ message: 'Unknown academic category' }); const query = AcademicRecord.find({ kind: req.params.kind }).sort({ createdAt: -1 }); res.json(req.params.kind === 'allocation' ? await populateAllocation(query) : await query); } catch (e) { next(e); } });
const revertScrutinizerToStaffIfUnassigned = async (scrutinizerId) => {
  if (!scrutinizerId) return;
  const stillAssigned = await AcademicRecord.exists({ kind: 'allocation', scrutinizerId });
  if (!stillAssigned) {
    await User.updateOne({ _id: scrutinizerId, role: 'scooter' }, { $set: { role: 'staff' }, $unset: { subject: '', subjectKey: '' } });
  }
};
app.post('/api/admin/academic/:kind', auth, roles('admin'), async (req, res, next) => { try { if (!['department', 'class', 'semester', 'subject', 'allocation', 'syllabus'].includes(req.params.kind)) return res.status(404).json({ message: 'Unknown academic category' }); if (req.params.kind === 'allocation') { const data = await validateAllocation(req.body); const record = await AcademicRecord.create({ kind: 'allocation', ...data }); await assignPendingMaterialsForScrutinizer(record, req.user.id); await audit(req.user, 'create', 'allocation', record._id, record.name); return res.status(201).json(await populateAllocation(AcademicRecord.findById(record._id))); } const { name, department, className, semester, academicYear, subject, topics, description } = req.body; if (!String(name || '').trim()) return res.status(400).json({ message: 'Name is required' }); const record = await AcademicRecord.create({ kind: req.params.kind, name: String(name).trim(), department, className, semester, academicYear, subject, topics: Array.isArray(topics) ? topics : [], description }); await audit(req.user, 'create', req.params.kind, record._id, record.name); res.status(201).json(record); } catch (e) { if (e.status) return res.status(e.status).json({ message: e.message }); next(e); } });
app.put('/api/admin/academic/:kind/:id', auth, roles('admin'), async (req, res, next) => { try { if (req.params.kind === 'allocation') { const previous = await AcademicRecord.findOne({ _id: req.params.id, kind: 'allocation' }).select('scrutinizerId'); const data = await validateAllocation(req.body, req.params.id); const record = await AcademicRecord.findOneAndUpdate({ _id: req.params.id, kind: 'allocation' }, { $set: { ...data, kind: 'allocation' } }, { returnDocument: 'after', runValidators: true }); if (!record) return res.status(404).json({ message: 'Academic record not found' }); if (previous?.scrutinizerId && String(previous.scrutinizerId) !== String(record.scrutinizerId || '')) { await revertScrutinizerToStaffIfUnassigned(previous.scrutinizerId); } await assignPendingMaterialsForScrutinizer(record, req.user.id); await audit(req.user, 'update', 'allocation', record._id, record.name); return res.json(await populateAllocation(AcademicRecord.findById(record._id))); } const record = await AcademicRecord.findOneAndUpdate({ _id: req.params.id, kind: 'allocation' === req.params.kind ? 'allocation' : req.params.kind }, req.body, { new: true, runValidators: true }); if (!record) return res.status(404).json({ message: 'Academic record not found' }); await audit(req.user, 'update', req.params.kind, record._id, record.name); res.json(record); } catch (e) { if (e.status) return res.status(e.status).json({ message: e.message }); next(e); } });
app.delete('/api/admin/academic/:kind/:id', auth, roles('admin'), async (req, res, next) => { try { const record = await AcademicRecord.findOneAndDelete({ _id: req.params.id, kind: req.params.kind }); if (!record) return res.status(404).json({ message: 'Academic record not found' }); if (req.params.kind === 'allocation' && record.scrutinizerId) { await revertScrutinizerToStaffIfUnassigned(record.scrutinizerId); } await audit(req.user, 'delete', req.params.kind, record._id, record.name); res.json({ message: 'Record deleted' }); } catch (e) { next(e); } });
const removeStoredFile = filePath => { const stored = path.basename(filePath || ''); if (stored) fs.promises.unlink(path.join(uploadDir, stored)).catch(() => { }); };
app.post('/api/admin/syllabus', auth, roles('admin'), upload.single('file'), async (req, res, next) => {
  try {
    const { department, academicYear, semester, subject, title } = req.body;
    if (!department?.trim() || !academicYear?.trim() || !semester?.trim() || !subject?.trim() || !title?.trim()) return res.status(400).json({ message: 'Department, academic year, semester, subject, and title are required' });
    if (!req.file) return res.status(400).json({ message: 'Upload a syllabus PDF' });
    if (req.file.mimetype !== 'application/pdf' && !req.file.originalname.toLowerCase().endsWith('.pdf')) { removeStoredFile(req.file.filename); return res.status(400).json({ message: 'Syllabus must be a PDF file' }); }
    const record = await AcademicRecord.create({ kind: 'syllabus', name: title.trim(), department: department.trim(), academicYear: academicYear.trim(), semester: semester.trim(), subject: subject.trim(), fileName: req.file.originalname, filePath: `/uploads/${req.file.filename}`, mimeType: req.file.mimetype });
    await audit(req.user, 'create', 'syllabus', record._id, record.name); res.status(201).json(record);
  } catch (error) { next(error); }
});
app.put('/api/admin/syllabus/:id', auth, roles('admin'), upload.single('file'), async (req, res, next) => {
  try {
    const record = await AcademicRecord.findOne({ _id: req.params.id, kind: 'syllabus' }); if (!record) return res.status(404).json({ message: 'Syllabus not found' });
    for (const key of ['department', 'academicYear', 'semester', 'subject']) if (typeof req.body[key] === 'string') record[key] = req.body[key].trim();
    if (typeof req.body.title === 'string') { if (!req.body.title.trim()) return res.status(400).json({ message: 'Syllabus title is required' }); record.name = req.body.title.trim(); }
    if (req.file) { if (req.file.mimetype !== 'application/pdf' && !req.file.originalname.toLowerCase().endsWith('.pdf')) { removeStoredFile(req.file.filename); return res.status(400).json({ message: 'Syllabus must be a PDF file' }); } removeStoredFile(record.filePath); record.fileName = req.file.originalname; record.filePath = `/uploads/${req.file.filename}`; record.mimeType = req.file.mimetype; }
    if (!record.department || !record.academicYear || !record.semester || !record.subject || !record.name) return res.status(400).json({ message: 'Department, academic year, semester, subject, and title are required' });
    await record.save(); await audit(req.user, 'update', 'syllabus', record._id, record.name); res.json(record);
  } catch (error) { next(error); }
});
app.delete('/api/admin/syllabus/:id', auth, roles('admin'), async (req, res, next) => { try { const record = await AcademicRecord.findOneAndDelete({ _id: req.params.id, kind: 'syllabus' }); if (!record) return res.status(404).json({ message: 'Syllabus not found' }); removeStoredFile(record.filePath); await audit(req.user, 'delete', 'syllabus', record._id, record.name); res.json({ message: 'Syllabus deleted' }); } catch (error) { next(error); } });
app.get('/api/admin/syllabus/:id/file', auth, roles('admin'), async (req, res, next) => { try { const record = await AcademicRecord.findOne({ _id: req.params.id, kind: 'syllabus' }); if (!record || !record.filePath) return res.status(404).json({ message: 'Syllabus PDF not found' }); const stored = path.basename(record.filePath); res.download(path.join(uploadDir, stored), path.basename(record.fileName || stored), error => { if (error && !res.headersSent) next(error); }); } catch (error) { next(error); } });
app.get('/api/notifications', auth, async (req, res, next) => { try { const notices = await Notification.find({ isActive: true, dismissedBy: { $ne: req.user.id }, targetAudience: { $in: ['all', req.user.role] }, $or: [{ targetUser: { $exists: false } }, { targetUser: req.user.id }] }).sort({ createdAt: -1 }).limit(100); res.json(notices.map(n => ({ ...n.toObject(), isRead: (n.readBy || []).some(id => id.toString() === req.user.id) }))); } catch (error) { next(error); } });
app.patch('/api/notifications/:id/read', auth, async (req, res, next) => { try { await Notification.updateOne({ _id: req.params.id }, { $addToSet: { readBy: req.user.id } }); res.json({ ok: true }); } catch (error) { next(error); } });
app.post('/api/notifications/read-all', auth, async (req, res, next) => { try { await Notification.updateMany({ isActive: true, targetAudience: { $in: ['all', req.user.role] }, $or: [{ targetUser: { $exists: false } }, { targetUser: req.user.id }] }, { $addToSet: { readBy: req.user.id } }); res.json({ ok: true }); } catch (error) { next(error); } });
app.post('/api/notifications/clear', auth, async (req, res, next) => { try { await Notification.updateMany({ isActive: true, targetAudience: { $in: ['all', req.user.role] }, $or: [{ targetUser: { $exists: false } }, { targetUser: req.user.id }] }, { $addToSet: { dismissedBy: req.user.id, readBy: req.user.id } }); res.json({ ok: true }); } catch (error) { next(error); } });
app.get('/api/admin/notifications', auth, roles('admin'), async (_req, res, next) => { try { res.json(await Notification.find({ isActive: true }).sort({ createdAt: -1 })); } catch (error) { next(error); } });
app.post('/api/admin/notifications', auth, roles('admin'), async (req, res, next) => { try { const { title, message, targetAudience, notificationType } = req.body; if (!title?.trim() || !message?.trim() || !['all', 'student', 'staff', 'scooter', 'admin', 'hod'].includes(targetAudience) || !['general', 'academic', 'approval', 'important'].includes(notificationType)) return res.status(400).json({ message: 'Enter a title, message, target audience, and notification type' }); const notice = await Notification.create({ title: title.trim(), message: message.trim(), targetAudience, notificationType, createdBy: req.user.id }); await audit(req.user, 'create', 'notification', notice._id, notice.title); res.status(201).json(notice); } catch (error) { next(error); } });
app.put('/api/admin/notifications/:id', auth, roles('admin'), async (req, res, next) => { try { const notice = await Notification.findById(req.params.id); if (!notice) return res.status(404).json({ message: 'Notification not found' }); const { title, message, targetAudience, notificationType } = req.body; if (title !== undefined) notice.title = String(title).trim(); if (message !== undefined) notice.message = String(message).trim(); if (targetAudience !== undefined) notice.targetAudience = targetAudience; if (notificationType !== undefined) notice.notificationType = notificationType; if (!notice.title || !notice.message || !['all', 'student', 'staff', 'scooter', 'admin', 'hod'].includes(notice.targetAudience) || !['general', 'academic', 'approval', 'important'].includes(notice.notificationType)) return res.status(400).json({ message: 'Enter a title, message, target audience, and notification type' }); await notice.save(); await audit(req.user, 'update', 'notification', notice._id, notice.title); res.json(notice); } catch (error) { next(error); } });
app.delete('/api/admin/notifications/:id', auth, roles('admin'), async (req, res, next) => { try { const notice = await Notification.findById(req.params.id); if (!notice) return res.status(404).json({ message: 'Notification not found' }); notice.isActive = false; await notice.save(); await audit(req.user, 'delete', 'notification', notice._id, notice.title); res.json({ message: 'Notification archived' }); } catch (error) { next(error); } });
app.get('/api/admin/audit', auth, roles('admin'), async (req, res, next) => { try { const filter = {}; if (req.query.user) filter.actorEmail = new RegExp(escapeRegex(String(req.query.user)), 'i'); if (req.query.role) filter.actorRole = req.query.role; if (req.query.activity) filter.action = new RegExp(escapeRegex(String(req.query.activity)), 'i'); if (req.query.start || req.query.end) { filter.createdAt = {}; if (req.query.start) filter.createdAt.$gte = new Date(String(req.query.start)); if (req.query.end) filter.createdAt.$lte = new Date(`${String(req.query.end)}T23:59:59.999Z`); } res.json(await AuditLog.find(filter).sort({ createdAt: -1 })); } catch (e) { next(e); } });
app.get('/api/allocations/me', auth, roles('staff', 'scooter'), async (req, res, next) => {
  try {
    const filter = req.user.role === 'staff'
      ? { $or: [{ facultyIds: req.user.id }, { facultyId: req.user.id }] }
      : { scrutinizerId: req.user.id };
    const allocations = await populateAllocation(AcademicRecord.find({ kind: 'allocation', ...filter }).sort({ academicYear: -1, semester: 1, department: 1, className: 1, subject: 1 }));
    if (req.user.role === 'staff') {
      const scrRecords = await AcademicRecord.find({ kind: 'allocation', scrutinizerId: { $exists: true, $ne: null } }).populate('scrutinizerId', 'name email');
      const enriched = allocations.map(a => {
        const obj = a.toObject ? a.toObject() : { ...a };
        const normSubj = String(obj.subject || '').trim().toLowerCase();
        const normYear = String(obj.academicYear || '').trim().toLowerCase();
        const normSem = String(obj.semester || '').trim().toLowerCase();
        const match = obj.scrutinizerId ? { scrutinizerId: obj.scrutinizerId } : scrRecords.find(s =>
          String(s.subject || '').trim().toLowerCase() === normSubj &&
          (!s.academicYear || !normYear || String(s.academicYear).trim().toLowerCase() === normYear) &&
          (!s.semester || !normSem || String(s.semester).trim().toLowerCase() === normSem)
        );
        return { ...obj, scrutinizer: match?.scrutinizerId ? { name: match.scrutinizerId.name, email: match.scrutinizerId.email } : null };
      });
      return res.json(enriched);
    }
    res.json(allocations);
  } catch (error) {
    next(error);
  }
});
app.get('/api/admin/materials', auth, roles('admin'), async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.subject) filter.subject = new RegExp(escapeRegex(String(req.query.subject)), 'i');
    if (req.query.faculty) filter.uploader = req.query.faculty;
    if (req.query.status === 'pending') filter.adminStatus = 'pending';
    if (req.query.status === 'approved') filter.adminStatus = 'approved';
    if (req.query.status === 'rejected') filter.adminStatus = 'rejected';
    if (req.query.status === 'correction-required') filter.adminStatus = 'correction-required';
    const docs = await Material.find(filter).populate('uploader', 'name email').sort({ createdAt: -1 }); res.json(docs);
  } catch (error) { next(error); }
});
app.post('/api/admin/materials/:id/review', auth, roles('admin'), async (req, res, next) => {
  try {
    const { decision, reason = '' } = req.body; const item = await Material.findById(req.params.id);
    if (!item) return res.status(404).json({ message: 'Document not found' });
    if (!['approve', 'reject', 'correction'].includes(decision)) return res.status(400).json({ message: 'Choose approve, reject, or correction required' });
    if (decision !== 'approve' && !String(reason).trim()) return res.status(400).json({ message: 'Enter a reason for rejection or correction' });
    item.adminReviewedBy = req.user.name; item.adminNote = String(reason).trim();
    if (decision === 'approve') { item.adminStatus = 'approved'; if (['pending-admin', 'admin-rejected', 'admin-correction'].includes(item.status)) item.status = 'pending-scooter'; }
    if (decision === 'reject') { item.adminStatus = 'rejected'; item.status = 'admin-rejected'; }
    if (decision === 'correction') { item.adminStatus = 'correction-required'; item.status = 'admin-correction'; }
    await item.save(); await audit(req.user, decision === 'correction' ? 'request-correction' : decision, 'material', item._id, `${item.title}${reason ? `: ${reason}` : ''}`);
    if (item.uploader) await Notification.create({ title: decision === 'approve' ? 'Document approved for review' : decision === 'reject' ? 'Document rejected' : 'Correction required', message: `${item.title}${reason ? `: ${reason}` : ''}`, targetAudience: 'staff', notificationType: 'approval', createdBy: req.user.id, targetUser: item.uploader });
    const saved = await Material.findById(item._id).populate('uploader', 'name email'); res.json(saved);
  } catch (error) { next(error); }
});
app.get('/api/materials', auth, async (req, res) => {
  let filter = {};
  if (req.user.role === 'student') filter = { status: 'published' };
  if (req.user.role === 'staff') filter = { uploader: req.user.id };
  if (req.user.role === 'scooter') {
    const assignments = await AcademicRecord.find({ kind: 'allocation', scrutinizerId: req.user.id }).select('subject academicYear semester');
    if (assignments.length) {
      filter = { scrutinizerId: req.user.id, status: { $in: ['pending-scooter', 'scooter-verified', 'scooter-rejected', 'pending-hod', 'hod-rejected', 'published'] } };
    } else if (req.user.subjectKey) {
      filter = { $or: [{ subjectKey: req.user.subjectKey }, { subjectKey: { $exists: false }, subject: new RegExp(`^${escapeRegex(req.user.subject || '')}$`, 'i') }] };
    } else return res.status(403).json({ message: 'No Scrutinizer allocation is assigned to this account' });
  }
  if (req.user.role !== 'student' && req.query.status) filter.status = req.query.status;
  if (req.query.category) filter.category = req.query.category;
  if (req.query.subject && req.user.role !== 'scooter') filter.subject = req.query.subject;
  const materials = await Material.find(filter).populate('uploader', 'name email').sort({ createdAt: -1 });
  if (req.user.role !== 'student') return res.json(materials);

  const registerNumber = normalizeRegisterNumber(req.user.registerNumber);
  const email = normalizeEmail(req.user.email);
  const studentMaterials = materials.flatMap(item => {
    const material = item.toObject();
    if (material.category !== 'marks') {
      delete material.marksData;
      return [material];
    }

    material.marksData = (material.marksData || []).filter(mark =>
      mark.studentId === req.user.id ||
      Boolean(registerNumber) && normalizeRegisterNumber(mark.rollNo) === registerNumber ||
      normalizeEmail(mark.rollNo) === email
    );
    return material.marksData.length ? [material] : [];
  });
  res.json(studentMaterials);
});
app.post('/api/materials', auth, roles('staff'), upload.single('file'), async (req, res, next) => {
  try {
    const { title, description, subject, semester, unit, category, examType, academicYear, marksData, className, allocationId } = req.body;
    if (!title?.trim() || !subject?.trim() || !category) return res.status(400).json({ message: 'Title, subject and category are required' });
    if (!req.file && category !== 'marks') return res.status(400).json({ message: 'Choose a document to upload' });
    const query = { kind: 'allocation', subject: new RegExp(`^${escapeRegex(subject.trim())}$`, 'i'), semester: new RegExp(`^${escapeRegex(String(semester || '').trim())}$`, 'i'), $or: [{ facultyIds: req.user.id }, { facultyId: req.user.id }] };
    if (academicYear) query.academicYear = new RegExp(`^${escapeRegex(String(academicYear).trim())}$`, 'i');
    if (allocationId) { if (!mongoose.isValidObjectId(allocationId)) return res.status(400).json({ message: 'Invalid faculty allocation' }); query._id = allocationId; }
    if (className) query.className = new RegExp(`^${escapeRegex(String(className).trim())}$`, 'i');
    const allocation = await AcademicRecord.findOne(query);
    if (!allocation) return res.status(403).json({ message: 'This subject, class, year and semester are not allocated to your Faculty account' });
    const reviewer = await AcademicRecord.findOne({ kind: 'allocation', scrutinizerId: { $exists: true, $ne: null }, subject: new RegExp(`^${escapeRegex(allocation.subject)}$`, 'i'), academicYear: new RegExp(`^${escapeRegex(allocation.academicYear)}$`, 'i'), semester: new RegExp(`^${escapeRegex(allocation.semester)}$`, 'i') });
    const item = await Material.create({ title: title.trim(), description, subject: allocation.subject, subjectKey: normalizeSubject(allocation.subject), subjectId: allocation._id, className: allocation.className, scrutinizerId: reviewer?.scrutinizerId, semester: allocation.semester, unit, category, examType, academicYear: allocation.academicYear, marksData: marksData ? JSON.parse(marksData) : [], fileName: req.file?.originalname, filePath: req.file ? `/uploads/${req.file.filename}` : '', mimeType: req.file?.mimetype, uploader: req.user.id, status: reviewer ? 'pending-scooter' : 'pending-assignment', adminStatus: 'approved' });
    if (reviewer) await Notification.create({ title: 'Document pending review', message: `${item.title} · ${item.subject} · Section ${item.className}`, targetAudience: 'scooter', notificationType: 'approval', createdBy: req.user.id, targetUser: reviewer.scrutinizerId });
    else await Notification.create({ title: 'Scrutinizer assignment required', message: `${item.title} · ${item.subject} · ${item.academicYear}, semester ${item.semester}`, targetAudience: 'admin', notificationType: 'approval', createdBy: req.user.id });
    await audit(req.user, 'upload', 'material', item._id, item.title); res.status(201).json(item);
  } catch (error) { next(error); }
});
app.put('/api/materials/:id', auth, roles('staff'), upload.single('file'), async (req, res) => {
  const item = await Material.findOne({ _id: req.params.id, uploader: req.user.id });
  if (!item) return res.status(404).json({ message: 'Material not found' });
  const subject = typeof req.body.subject === 'string' ? req.body.subject : item.subject;
  Object.assign(item, req.body, { subjectKey: normalizeSubject(subject), status: 'pending-admin', adminStatus: 'pending', adminNote: '', adminReviewedBy: '', scooterNote: '', hodNote: '' });
  if (req.file) { item.fileName = req.file.originalname; item.filePath = `/uploads/${req.file.filename}`; item.mimeType = req.file.mimetype; }
  await item.save(); await audit(req.user, 'update', 'material', item._id, item.title); res.json(item);
});
app.post('/api/materials/:id/scooter-review', auth, roles('scooter'), async (req, res) => {
  const { decision, note } = req.body; const item = await Material.findById(req.params.id);
  if (!item) return res.status(404).json({ message: 'Not found' });
  if (!item.scrutinizerId || item.scrutinizerId.toString() !== req.user.id) return res.status(403).json({ message: 'This material is assigned to a different Scrutinizer' });
  if (decision === 'approve' && item.status !== 'pending-scooter') return res.status(400).json({ message: 'This document is not ready for Scrutinizer review' });
  if (decision === 'reject' && !['pending-scooter', 'scooter-verified', 'pending-hod', 'published'].includes(item.status)) return res.status(400).json({ message: 'This document cannot be rejected in its current state' });
  if (!['approve', 'reject'].includes(decision)) return res.status(400).json({ message: 'Choose approve or reject' });
  if (decision === 'reject' && !String(note || '').trim()) return res.status(400).json({ message: 'Enter a reason for rejection' });
  if (decision === 'reject') { item.status = 'scooter-rejected'; item.scooterReviewedBy = req.user.name; item.scooterNote = String(note).trim(); item.publishedAt = undefined; }
  else { item.status = 'published'; item.scooterReviewedBy = req.user.name; item.scooterNote = String(note || 'Approved').trim(); item.publishedAt = new Date(); }
  await item.save(); await audit(req.user, decision === 'reject' ? 'reject' : 'verify', 'material', item._id, item.title); res.json(item);
});
app.post('/api/materials/:id/hod-review', auth, roles('hod'), async (req, res) => {
  const { decision, note } = req.body; const item = await Material.findById(req.params.id);
  if (!item) return res.status(404).json({ message: 'Not found' });
  if (decision === 'reject') return res.status(400).json({ message: 'HOD approval does not support rejection' });
  item.status = 'published'; item.hodReviewedBy = req.user.name; item.hodNote = note || 'Approved'; item.publishedAt = new Date();
  await item.save(); await audit(req.user, 'publish', 'material', item._id, item.title); res.json(item);
});
app.delete('/api/materials/:id', auth, roles('staff'), async (req, res) => {
  const item = await Material.findOneAndDelete({ _id: req.params.id, uploader: req.user.id, status: { $in: ['draft', 'scooter-rejected', 'hod-rejected'] } });
  if (!item) return res.status(400).json({ message: 'Only your drafts or rejected items can be deleted' });
  res.json({ message: 'Deleted' });
});
app.post('/api/marks', auth, roles('staff'), async (req, res, next) => {
  const subject = typeof req.body.subject === 'string' ? req.body.subject.trim() : '';
  const examType = typeof req.body.examType === 'string' ? req.body.examType.trim() : '';
  const registerNumber = normalizeRegisterNumber(req.body.registerNumber);
  const score = Number(req.body.score);
  const total = Number(req.body.total);
  const hasScore = (typeof req.body.score === 'number' || typeof req.body.score === 'string' && req.body.score.trim() !== '') && Number.isFinite(score);
  const hasTotal = (typeof req.body.total === 'number' || typeof req.body.total === 'string' && req.body.total.trim() !== '') && Number.isFinite(total);

  if (!subject || !['CAT-1', 'CAT-2', 'CAT-3'].includes(examType) || !registerNumber) {
    return res.status(400).json({ message: 'Subject, CAT exam and student register number are required' });
  }
  if (!hasScore || !hasTotal || score < 0 || total <= 0 || score > total) {
    return res.status(400).json({ message: 'Enter a valid mark between 0 and the maximum mark' });
  }

  try {
    const student = await User.findOne({ registerNumber, role: 'student' }).select('_id name email registerNumber');
    if (!student) return res.status(404).json({ message: 'No student account was found for that register number' });

    const subjectKey = normalizeSubject(subject);
    let item = await Material.findOne({
      category: 'marks', uploader: req.user.id, subjectKey, examType, status: 'published'
    }).sort({ createdAt: -1 });
    const mark = {
      studentId: student._id.toString(),
      studentName: student.name,
      rollNo: student.registerNumber,
      score,
      total
    };

    if (!item) {
      item = new Material({
        title: `${examType} Marks`,
        subject,
        subjectKey,
        category: 'marks',
        examType,
        marksData: [mark],
        uploader: req.user.id,
        status: 'published',
        publishedAt: new Date()
      });
    } else {
      const existingIndex = item.marksData.findIndex(entry =>
        entry.studentId === mark.studentId || normalizeRegisterNumber(entry.rollNo) === registerNumber
      );
      if (existingIndex < 0) item.marksData.push(mark);
      else item.marksData[existingIndex] = mark;
      item.publishedAt = item.publishedAt || new Date();
    }

    await item.save();
    res.status(200).json({ message: 'Marks saved and published to the student' });
  } catch (error) {
    next(error);
  }
});
app.get('/api/marks/me', auth, roles('student'), async (req, res) => {
  const docs = await Material.find({ category: 'marks', status: 'published' });
  const rows = docs.flatMap(d => d.marksData
    .filter(m => m.studentId === req.user.id || normalizeEmail(m.rollNo) === normalizeEmail(req.user.email))
    .map(m => ({ ...m.toObject(), subject: d.subject, exam: d.examType, title: d.title })));
  res.json(rows);
});

registerExpandedModules({
  app,
  mongoose,
  auth,
  roles,
  upload,
  uploadDir,
  User,
  Material,
  AcademicRecord,
  Notification,
  audit,
  canAccessMaterial,
  escapeRegex
});

app.use((error, _req, res, _next) => {
  console.error('API error:', error);
  res.status(500).json({ message: 'An unexpected server error occurred.' });
});

mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/mca_eduvault')
  .then(() => app.listen(process.env.PORT || 5000, () => console.log('EduVault API running')))
  .catch(err => { console.error('MongoDB connection failed:', err.message); process.exit(1) });
