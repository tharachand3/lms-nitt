import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { PrismaClient } from '@prisma/client';

const teachingDepartments: Record<string, string> = {
  CL: 'Chemical Engineering', CE: 'Civil Engineering', CSE: 'Computer Science and Engineering',
  EE: 'Electrical and Electronics Engineering', ECE: 'Electronics and Communication Engineering',
  ICE: 'Instrumentation and Control Engineering', MECH: 'Mechanical Engineering',
  MME: 'Metallurgical and Materials Engineering', PROD: 'Production Engineering', ARCH: 'Architecture',
};
const serviceDepartments = {
  MA: 'Mathematics', PH: 'Physics', CH: 'Chemistry', HSS: 'Humanities and Social Sciences',
  SW: 'Student Welfare / NSS-NCC-NSO',
};

interface Manifest {
  sha256: string;
  courses: { code: string; title: string; credits: number; host: string }[];
  entries: { department: string; code: string; category: string; recommendedSemester: number | null; prerequisites: string | null }[];
  warnings: string[];
}

// ENIR11 is hosted by CL. Programme participation is stored independently.
// A checked manifest lets CI seed without Python; regenerate with compile-curriculum.py.
export async function importSyllabus(prisma: PrismaClient) {
  const workbook = readFileSync(new URL('./data/2025 Syllabus.xlsx', import.meta.url));
  const manifest: Manifest = JSON.parse(readFileSync(new URL('./data/curriculum-2025.json', import.meta.url), 'utf8'));
  if (createHash('sha256').update(workbook).digest('hex') !== manifest.sha256) {
    throw new Error('Workbook changed. Recompile and review the 2025 curriculum manifest before seeding.');
  }
  const reserved = new Set(['CS301', 'CS302', 'CS303', 'EC301', 'ME301']);
  if (manifest.courses.some(course => reserved.has(course.code))) throw new Error('Demo course collision');
  await prisma.$transaction(async tx => {
    const departments = new Map<string,string>();
    const programmes = new Map<string,string>();
    const courses = new Map<string,string>();
    for (const [code,name] of Object.entries({ ...teachingDepartments, ...serviceDepartments })) {
      const dept = await tx.department.upsert({ where: { code }, create: { code, name }, update: {} });
      departments.set(code,dept.id);
      if (!(code in teachingDepartments)) continue;
      const arch = code === 'ARCH';
      const programmeCode = arch ? 'BARCH-ARCH' : 'BTECH-' + code;
      const prog = await tx.programme.upsert({ where: { code: programmeCode }, update: {},
        create: { code: programmeCode, name: arch ? 'Bachelor of Architecture' : 'B.Tech. ' + name,
          level: 'UG', durationYears: arch ? 5 : 4, departmentId: dept.id } });
      programmes.set(code,prog.id);
    }
    for (const {code,title,credits,host} of manifest.courses) {
      const fields = {title, credits, departmentId: departments.get(host)!};
      const course = await tx.course.upsert({where: {code}, create: {code,...fields}, update: fields});
      courses.set(code,course.id);
    }
    for (const {department,code,...details} of manifest.entries) {
      const key = {programmeId: programmes.get(department)!, courseId: courses.get(code)!, curriculumYear: 2025};
      await tx.programmeCurriculumEntry.upsert({where: {programmeId_courseId_curriculumYear: key},
        create: {...key,...details}, update: details});
    }
  }, {timeout: 180000});
  for (const warning of manifest.warnings) console.log('[Curriculum]', warning);
  console.log(`[Curriculum] 2025: ${manifest.courses.length} courses, ${manifest.entries.length} curriculum entries.`);
}
