import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Badge } from './ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './ui/collapsible';
import { formatTermLabel } from '../services/SemesterService';

export interface ScholarGradeRecord {
  id: number;
  semester: string;
  year: number;
  gpa?: number | null;
  grades?: Record<string, string | number> | null;
  renewal_eligibility?: { status?: string } | null;
}

// Calendar order within a year: 2nd (Jan-May), summer (Jun-Jul), 1st (Aug-Dec).
const SEMESTER_ORDER: Record<string, number> = { '2nd': 0, summer: 1, '1st': 2 };

const ELIGIBILITY_LABELS: Record<string, string> = {
  eligible: 'Eligible',
  not_eligible: 'Not eligible',
  waiting: 'Waiting for grades',
};

function SemesterGradeCard({ record }: { record: ScholarGradeRecord }) {
  const [open, setOpen] = useState(false);
  const grades = Object.entries(record.grades ?? {});
  const status = record.renewal_eligibility?.status;

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-lg border border-[#e0e0e0] bg-white">
      <CollapsibleTrigger className="flex w-full items-center justify-between gap-3 px-3 py-3 text-left sm:px-4">
        <div>
          <p className="text-sm font-semibold text-[#1A1A1A]">
            {formatTermLabel(record.semester, record.year)}
          </p>
          <p className="text-xs text-[#6c757d]">{grades.length} subject{grades.length === 1 ? '' : 's'}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Badge variant="outline">GPA {record.gpa != null ? Number(record.gpa).toFixed(2) : '—'}</Badge>
          <ChevronDown className={`h-4 w-4 text-[#6c757d] transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 border-t border-[#e0e0e0] px-3 py-3 sm:px-4">
        {status && (
          <p className="text-xs text-[#334155]">Renewal check: {ELIGIBILITY_LABELS[status] ?? status}</p>
        )}
        {grades.length > 0 ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {grades.map(([course, grade]) => (
              <div key={course} className="flex justify-between gap-3 rounded border border-[#E2E8F0] px-2.5 py-2 text-xs">
                <span className="truncate text-[#475569]">{course}</span>
                <strong className="shrink-0 text-[#1A1A1A]">{String(grade)}</strong>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[#6c757d]">No subject grades for this semester.</p>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

interface ScholarGradeHistoryProps {
  records: ScholarGradeRecord[];
}

export function ScholarGradeHistory({ records }: ScholarGradeHistoryProps) {
  if (records.length === 0) {
    return <p className="text-xs text-[#6c757d]">No grades imported yet.</p>;
  }

  const sorted = [...records].sort((a, b) => (
    a.year - b.year || (SEMESTER_ORDER[a.semester] ?? 3) - (SEMESTER_ORDER[b.semester] ?? 3)
  ));

  return (
    <div className="space-y-2">
      {sorted.map((record) => (
        <SemesterGradeCard key={record.id} record={record} />
      ))}
    </div>
  );
}
