import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, ArrowLeft, ChevronRight } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiRequest, downloadAuthorizedFile } from '@/lib/api';
import { doctoralLabel as label, formatRoleCode } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PaginationBar, Skeleton } from '@/components/ui/skeleton';

type Unit = { code: string; name: string };
type Student = {
  id: string; rollNumber: string; user: { fullName: string; isActive: boolean; avatarUrl: string | null };
  department: Unit; programme: Unit; admissionYear: number; currentSemester: number; section: string;
};
type Course = { code: string; title: string; credits: number };
type Offering = {
  id: string; course: Course; section: string;
  semester: { name: string; startDate: string; academicYear: { label: string } };
};
type Details = Student & {
  marksheets: number[];
  user: { email: string; phone: string | null };
  address: { permanentAddress: string | null; correspondenceAddress: string | null } | null;
  enrolments: { courseOffering: Offering; enrolledAt: string; isActive: boolean }[];
  marks: { id: string; marksObtained: string | null; isAbsent: boolean; publishedAt: string | null;
    component: { name: string; maxMarks: string; weightage: string; courseOffering: Offering } }[];
  projects: { id: string; title: string; academicTerm: string;
    reviews: { reviewNumber: number; marks: string | null; scheduledAt: string }[] }[];
  researchArea: string | null; researchStage: string | null; provisionalRegDate: string | null;
  prescribedCourses: { course: Course; status: string; grade: string | null; isNptel: boolean }[];
  phdEvaluations: { evaluationType: string; outcome: string; evaluationDate: string | null }[];
  progressReviews: { id: string; reviewType: string; semesterLabel: string; outcome: string; reviewDate: string }[];
};
const date = (v: string | null) => v ? new Date(v).toLocaleDateString('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata',
}) : 'Not recorded';
const options = { gcTime: 0, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false };

// Fictional portraits only for seeded demo identities.
const demoStudents = new Set([
  '106124001:Aravindh Subramanian',
  '406125003:Karthikeyan Venkataraman',
  '406125004:Ananya Krishnan',
]);

function StudentPhoto({ student, large = false }: { student: Student; large?: boolean }) {
  const { avatarUrl, fullName } = student.user;
  const [failed, setFailed] = useState<string | null>(null);
  const size = large ? 'h-28 w-24 text-2xl' : 'h-20 w-16 text-lg';
  const frame = size + ' shrink-0 rounded-md border border-border bg-canvas-subtle';
  if (avatarUrl && avatarUrl !== failed && /^https?:\/\//i.test(avatarUrl)) {
    return <img src={avatarUrl} referrerPolicy="no-referrer" alt={`Profile photo of ${fullName}`}
      className={frame + ' object-cover object-top'} onError={() => setFailed(avatarUrl)} />;
  }
  if (import.meta.env.DEV && !avatarUrl && demoStudents.has(student.rollNumber + ':' + fullName)) {
    const src = `${import.meta.env.BASE_URL}src/assets/demo-students/${student.rollNumber}.jpg`;
    if (failed !== src) return <img src={src} alt={`Demo portrait of ${fullName}`}
      className={frame + ' object-cover object-top'} onError={() => setFailed(src)} />;
  }
  const initials = fullName.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  return <span role="img" aria-label="Photo unavailable" className={frame + ' flex flex-col items-center justify-center gap-1 font-semibold text-text-secondary'}>
    {initials}<span className="text-[10px] font-normal">No photo</span>
  </span>;
}

export default function StudentRecords() {
  const { activeAssignment } = useAuth();
  const [input, setInput] = useState('');
  const [filters, setFilters] = useState({ query: '', page: 1 });
  const [id, setId] = useState('');
  const search = useQuery({
    ...options, queryKey: ['student-search', activeAssignment?.id, filters],
    enabled: !!filters.query,
    queryFn: ({ signal }) => apiRequest<Student[]>('/student-records/search', {
      method: 'POST', body: JSON.stringify(filters), signal,
    }),
  });
  const record = useQuery({
    ...options, queryKey: ['student-record', activeAssignment?.id, id], enabled: !!id,
    queryFn: async ({ signal }) => (await apiRequest<Details>('/student-records/' + id, { signal })).data,
  });
  const current = id ? record : search;
  return <div className="space-y-5">
    <header className="border-b border-border pb-4">
      <p className="mb-2 text-xs font-semibold text-text-secondary">{activeAssignment && formatRoleCode(activeAssignment.roleCode)} · Read-only access</p>
      <h1 className="workspace-title">Student records</h1>
      <p className="text-sm text-text-secondary">Confidential academic information. Searches and record views are logged.</p>
    </header>
    {id ? <Button variant="outline" onClick={() => setId('')}><ArrowLeft size={16}/>Back to results</Button> :
      <Card><CardContent>
        <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={e => {
          e.preventDefault();
          const query = input.trim().replace(/\s+/g, ' ');
          if (query.length < 2) return;
          if (filters.query === query && filters.page === 1) void search.refetch();
          else setFilters({ query, page: 1 });
        }}>
          <label className="min-w-0 flex-1 space-y-2 text-sm font-medium">
            Search by name or roll number
            <Input className="mt-2" type="search" autoComplete="off" value={input} minLength={2} maxLength={100}
              onChange={e => setInput(e.target.value)} placeholder="Enter a name or roll number" />
          </label>
          <Button className="h-10" disabled={input.trim().length < 2 || search.isFetching}><Search size={16}/>Search</Button>
          {filters.query && <Button className="h-10" type="button" variant="outline" onClick={() => {
            setInput(''); setFilters({ query: '', page: 1 });
          }}>Clear</Button>}
        </form>
        <p className="mt-2 text-xs text-text-secondary">You can also search by email, department, programme or course.</p>
      </CardContent></Card>}
    {current.isFetching ? <Skeleton className="h-28"/> : current.isError ?
      <p role="alert" className="flex w-full flex-wrap items-center justify-between gap-3 break-words text-sm text-rose-800 dark:text-rose-200">{current.error.message} <Button variant="outline" onClick={() => current.refetch()}>Retry</Button></p> :
      id ? record.data && <StudentHistory student={record.data}/> :
      search.data && <section className="space-y-4">
        <h2 className="break-words text-base font-semibold" aria-live="polite">{search.data.meta?.total} {search.data.meta?.total === 1 ? 'result' : 'results'} for “{filters.query}”</h2>
        {!search.data.data.length && <p>No matches. Check the spelling or try a roll number.</p>}
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {search.data.data.map(s => <button key={s.id} onClick={() => setId(s.id)}
            className="group flex min-w-0 flex-col rounded-lg border border-border bg-canvas-surface text-left text-sm shadow-sm transition-colors hover:border-[#b29559]">
            <span className="flex w-full flex-1 items-start gap-4 p-4">
              <StudentPhoto student={s}/>
              <span className="min-w-0 break-words">
                <strong className="block text-base">{s.user.fullName}</strong>
                <span className="mt-1 block font-mono text-sm font-semibold text-[color:var(--brand-primary)]">{s.rollNumber}</span>
                <span className="mt-2 block text-text-secondary">{s.programme.name}</span>
              </span>
            </span>
            <span className="flex w-full flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-xs">
              <span className="text-text-secondary">{s.department.code} · {s.admissionYear} intake · Sem {s.currentSemester}</span>
              <span className="inline-flex items-center gap-1 font-semibold text-[color:var(--brand-primary)] group-hover:underline">View history <ChevronRight size={14}/></span>
            </span>
          </button>)}
        </div>
        <PaginationBar meta={search.data.meta} onPageChange={page => setFilters({ ...filters, page })}/>
      </section>}
  </div>;
}

function StudentHistory({ student: s }: { student: Details }) {
  const [error, setError] = useState('');
  const offerings = new Map([...s.enrolments.map(e => e.courseOffering), ...s.marks.map(m => m.component.courseOffering)].map(o => [o.id, o]));
  const courses = [...offerings.values()].sort((a,b) => b.semester.startDate.localeCompare(a.semester.startDate));
  return <article className="space-y-5 break-words text-sm">
    <Card>
      <CardHeader className="flex-row items-center gap-4 space-y-0">
        <StudentPhoto student={s} large/>
        <div className="min-w-0 space-y-1">
          <h2 className="text-xl font-semibold">{s.user.fullName}</h2>
          <p className="font-mono font-semibold text-[color:var(--brand-primary)]">{s.rollNumber}</p>
          <p>{s.programme.name} · {s.department.name}</p>
          <p className="text-xs text-text-secondary">{s.user.isActive ? 'Active account' : 'Inactive account'}</p>
        </div>
      </CardHeader>
      <CardContent><dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[
          ['Admission year',s.admissionYear], ['Semester / Section',s.currentSemester + ' / ' + s.section],
          ['Programme',s.programme.code], ['Institutional email',s.user.email], ['Phone',s.user.phone],
          ['Department',s.department.code], ['Permanent address',s.address?.permanentAddress],
          ['Correspondence address',s.address?.correspondenceAddress],
        ].map(([key,val]) => <div key={key} className="min-w-0"><dt className="text-xs text-text-secondary">{key}</dt>
          <dd className="mt-1 whitespace-pre-line break-words font-medium">{val || 'Not recorded'}</dd></div>)}
      </dl></CardContent>
    </Card>
    <Card>
      <CardHeader><CardTitle>Issued marksheets</CardTitle></CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {!s.marksheets.length && <p className="text-text-secondary">No official marksheets on file.</p>}
        {s.marksheets.map(term => <Button variant="outline" key={term} onClick={async () => {
          setError('');
          try {
            await downloadAuthorizedFile('/student-records/' + s.id + '/marksheets/' + term, 'semester-' + term + '.pdf');
          } catch { setError('The marksheet could not be downloaded. Check availability and try again.'); }
        }}>Semester {term} · PDF</Button>)}
        {error && <p role="alert" className="w-full break-words text-sm text-rose-800 dark:text-rose-200">{error}</p>}
      </CardContent>
    </Card>
    <Card>
      <CardHeader><CardTitle>Enrolment history and published marks</CardTitle>
        <p className="text-xs text-text-secondary">LMS assessment records only. Official semester marksheets and transcripts are issued separately.</p>
      </CardHeader>
      {!courses.length && <CardContent>No enrolments or published marks recorded.</CardContent>}
      {courses.map(o => {
        const enrolment = s.enrolments.find(e => e.courseOffering.id === o.id);
        const marks = s.marks.filter(m => m.component.courseOffering.id === o.id);
        return <section className="space-y-2 border-b border-border p-4 last:border-0" key={o.id}>
          <p className="text-xs text-text-secondary">{o.semester.name} · {o.semester.academicYear.label} · Section {o.section} · {o.course.credits} credits</p>
          <h3 className="font-semibold">{o.course.code} · {o.course.title}</h3>
          {enrolment && <p className="text-xs">{enrolment.isActive ? 'Active' : 'Inactive'} enrolment · {date(enrolment.enrolledAt)}</p>}
          {!marks.length ? <p className="text-text-muted">No published marks.</p> :
            marks.map(m => <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-canvas px-3 py-2">
              <span>{m.component.name} · {m.component.weightage}% weight <small className="block text-text-secondary">Published {date(m.publishedAt)}</small></span>
              <strong>{m.isAbsent ? 'Absent' : (m.marksObtained ?? '—') + ' / ' + m.component.maxMarks}</strong>
            </div>)}
        </section>;
      })}
    </Card>
    {s.projects.map(p => <Card key={p.id}><CardHeader><CardTitle>Project · {p.title}</CardTitle>{p.academicTerm}</CardHeader>
      <CardContent>{p.reviews.length ? p.reviews.map(r => <p key={r.reviewNumber}>Review {r.reviewNumber} · {date(r.scheduledAt)} · {r.marks ?? '—'} / 100</p>) : 'No published reviews.'}</CardContent></Card>)}
    {(s.researchArea || s.provisionalRegDate || s.researchStage || s.prescribedCourses.length || s.phdEvaluations.length || s.progressReviews.length) ?
      <Card><CardHeader><CardTitle>Doctoral record</CardTitle>
        <p>{[s.researchArea, s.researchStage && label(s.researchStage),
          s.provisionalRegDate && 'Registered ' + date(s.provisionalRegDate)].filter(Boolean).join(' \u00b7 ')}</p>
      </CardHeader><CardContent className="space-y-3">
        {s.prescribedCourses.map(c => <p key={c.course.code}>{c.course.code} · {c.course.title} {c.isNptel && '(NPTEL)'} · {label(c.status)} {c.grade && '· Grade ' + c.grade}</p>)}
        {s.phdEvaluations.map(e => <p key={e.evaluationType}>{label(e.evaluationType)} · {date(e.evaluationDate)} · {label(e.outcome)}</p>)}
        {s.progressReviews.map(r => <p key={r.id}>{label(r.reviewType)} · {r.semesterLabel} · {date(r.reviewDate)} · {label(r.outcome)}</p>)}
      </CardContent></Card> : null}
  </article>;
}
