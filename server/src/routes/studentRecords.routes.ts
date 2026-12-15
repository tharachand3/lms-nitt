import { Router } from 'express';
import { lstat, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { buildPaginationMeta, sendSuccess } from '../lib/response.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { AppError } from '../middleware/error.middleware.js';
import { auditLog } from '../services/audit.service.js';
import { env } from '../config/env.js';

const router = Router();
// Only issued PDFs placed by the records office belong here. No HTTP upload path.
const issued = fileURLToPath(new URL('../../storage/issued-marksheets/', import.meta.url));
async function sheets(id: string) {
  const directory = path.join(issued, id);
  try {
    if (!(await lstat(directory)).isDirectory()) return [];
    const files = await readdir(directory, { withFileTypes: true });
    return files.filter(f => f.isFile() && /^semester-([1-9]|1[0-9]|20)\.pdf$/.test(f.name))
      .map(f => Number(f.name.slice(9, -4))).sort((a, b) => b - a);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw new AppError(503, 'STORAGE_UNAVAILABLE', 'Issued marksheets are temporarily unavailable.');
  }
}
router.use(authenticate, (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const office = req.auth!.assignments.find(a =>
    (a.roleCode === 'DIRECTOR' || a.roleCode === 'REGISTRAR') &&
    a.scopeType === 'INSTITUTE' && a.permissions.includes('student_records:read'));
  if (!office || (env.NODE_ENV === 'production' && !env.STUDENT_RECORDS_ENABLED)) {
    return next(new AppError(403, 'FORBIDDEN', 'Student records access is restricted.'));
  }
  res.locals.office = office.roleCode;
  next();
});

const codeName = { select: { code: true, name: true } };
const identity = {
  id: true, rollNumber: true, currentSemester: true, admissionYear: true, section: true,
  programme: codeName, department: codeName,
  user: { select: { fullName: true, isActive: true, avatarUrl: true } },
} satisfies Prisma.StudentProfileSelect;
const course = { select: { code: true, title: true, credits: true } };
const offering = { select: {
  id: true, section: true, course,
  semester: { select: { name: true, startDate: true, academicYear: { select: { label: true } } } },
} };
const search = z.object({
  query: z.string().trim().min(2).max(100),
  page: z.number().int().min(1).max(10000).default(1),
}).strict();

// Keep personal search terms out of URLs, browser history and audit payloads.
router.post('/search', async (req, res, next) => {
  try {
    const { query, page } = search.parse(req.body);
    // Prisma contains uses LIKE patterns. Keep punctuation literal in names and roll numbers.
    const match = { contains: query.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const };
    const subject = { OR: [{ code: match }, { title: match }] };
    const where: Prisma.StudentProfileWhereInput = { OR: [
      { rollNumber: match }, { user: { fullName: match } }, { user: { email: match } },
      { programme: { OR: [{ code: match }, { name: match }] } },
      { department: { OR: [{ code: match }, { name: match }] } },
      { enrolments: { some: { courseOffering: { course: subject } } } },
      { prescribedCourses: { some: { course: subject } } },
    ] };
    const limit = 15;
    const [total, rows] = await prisma.$transaction([
      prisma.studentProfile.count({ where }),
      prisma.studentProfile.findMany({ where, select: identity, orderBy: { rollNumber: 'asc' },
        take: limit, skip: (page - 1) * limit }),
    ]);
    await auditLog({ req, action: 'SEARCH_STUDENT_RECORDS', module: 'STUDENT_RECORDS',
      entityType: 'StudentProfile', auditScope: 'SYSTEM', newValue: { office: res.locals.office, page } });
    sendSuccess(res, rows, 200, buildPaginationMeta(page, limit, total));
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const record = await prisma.studentProfile.findUnique({ where: { id }, select: {
      ...identity, user: { select: { ...identity.user.select, email: true, phone: true } },
      address: { select: { permanentAddress: true, correspondenceAddress: true } },
      enrolments: { orderBy: { enrolledAt: 'desc' }, select: {
        isActive: true, enrolledAt: true, courseOffering: offering,
      } },
      marks: { where: { status: 'PUBLISHED' }, orderBy: { publishedAt: 'desc' }, select: {
        id: true, marksObtained: true, isAbsent: true, publishedAt: true,
        component: { select: { name: true, maxMarks: true, weightage: true, courseOffering: offering } },
      } },
      projects: { select: { id: true, title: true, academicTerm: true,
        reviews: { where: { status: 'PUBLISHED' }, orderBy: { reviewNumber: 'asc' },
          select: { reviewNumber: true, marks: true, scheduledAt: true } } } },
      researchArea: true, researchStage: true, provisionalRegDate: true,
      prescribedCourses: { select: { course, status: true, grade: true, isNptel: true } },
      phdEvaluations: { where: { isPublished: true }, select: {
        evaluationType: true, evaluationDate: true, outcome: true } },
      progressReviews: { where: { isPublished: true }, orderBy: { reviewDate: 'desc' },
        select: { id: true, semesterLabel: true, reviewType: true, reviewDate: true, outcome: true } },
    } });
    if (!record) throw new AppError(404, 'NOT_FOUND', 'Student record not found.');
    await auditLog({ req, action: 'VIEW_STUDENT_RECORD', module: 'STUDENT_RECORDS',
      auditScope: 'SYSTEM', entityType: 'StudentProfile', entityId: id, newValue: { office: res.locals.office } });
    sendSuccess(res, { ...record, marksheets: await sheets(id) });
  } catch (err) { next(err); }
});

router.get('/:id/marksheets/:semester', async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const semester = z.coerce.number().int().min(1).max(20).parse(req.params.semester);
    const student = await prisma.studentProfile.findUnique({ where: { id }, select: { id: true } });
    if (!student || !(await sheets(id)).includes(semester)) {
      throw new AppError(404, 'NOT_FOUND', 'No issued marksheet is available.');
    }
    await auditLog({ req, action: 'REQUEST_MARKSHEET', module: 'STUDENT_RECORDS',
      auditScope: 'SYSTEM', entityType: 'StudentProfile', entityId: id,
      newValue: { office: res.locals.office, semester } });
    res.download(path.join(issued, id, 'semester-' + semester + '.pdf'),
      'marksheet-semester-' + semester + '.pdf', { cacheControl: false }, err => {
        if (!err) return;
        if (res.headersSent) return res.destroy();
        const missing = (err as NodeJS.ErrnoException).code === 'ENOENT' || ('status' in err && err.status === 404);
        next(missing ? new AppError(404, 'NOT_FOUND', 'No issued marksheet is available.')
          : new AppError(503, 'STORAGE_UNAVAILABLE', 'Could not retrieve the marksheet.'));
      });
  } catch (err) { next(err); }
});
export default router;
