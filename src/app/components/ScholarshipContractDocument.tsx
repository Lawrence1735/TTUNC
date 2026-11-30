import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import uncLogo from 'figma:asset/eef587e99e62123e5e21920dbfa354179bbf6b55.png';
import { api } from '../services/api';
import { Button } from './ui/button';
import { Input } from './ui/input';
import type { ScholarshipContract } from './ScholarshipContractsPanel';


const POLICIES = [
  'That it is the only University scholarship I presently enjoy.',
  'That I will not incur any failing grade, and in-progress (IP) grade in the duration of my scholarship grant.',
  'That I will not drop any subject that I am enrolled in.',
  'That I will not shift to another course without prior approval of SSFGO and respective Coordinator.',
  'That I am willing to represent the University in external engagements, and that I discharge UNC from any liability due to injury and harm.',
  'That I will abide by all the rules and regulations stated in the College Student Manual.',
  'That any disciplinary action taken against me by the Committee on Discipline will be a ground for the cancellation of my scholarship.',
  'That failure to meet and maintain any of these requirements may be a ground for the termination of my scholarship.',
];

const EDITABLE_FIELDS = ['student_number', 'department', 'year_level', 'mobile_phone', 'email'] as const;
const DEPARTMENT_LABELS: Record<string, string> = {
  cea: 'College of Engineering and Architecture (CEA)',
  sba: 'School of Business and Accountancy (SBA)',
  scis: 'School of Computer and Information Sciences (SCIS)',
  sted: 'School of Teacher Education (STEd)',
  ssns: 'School of Social and Natural Sciences (SSNS)',
  ccje: 'College of Criminal Justice Education (CCJE)',
  shs: 'Senior High School (SHS)',
};

// Displays Philippine mobile numbers as 09XX XXX XXXX, whether stored as 9XXXXXXXXX, 09XXXXXXXXX or +639XXXXXXXXX.
function formatMobilePhone(value: string): string {
  let digits = value.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('63')) digits = `0${digits.slice(2)}`;
  if (digits.length === 10 && digits.startsWith('9')) digits = `0${digits}`;
  if (digits.length !== 11 || !digits.startsWith('09')) return value;
  return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
}
type EditableField = (typeof EDITABLE_FIELDS)[number];

// Field rows follow the layout of the UNC Non-Academic Scholarship Form (UNC-FM-SG-03).
const FIELD_ROWS: Array<[[string, string], [string, string]]> = [
  [['name', 'Name:'], ['student_number', 'Student No.:']],
  [['department', 'Department:'], ['year_level', 'Year Level:']],
  [['mobile_phone', 'Mobile Phone No.:'], ['email', 'Email Address:']],
  [['scholarship', 'Scholarship:'], ['semester_school_year', 'Semester & School Year:']],
];

const EDITABLE_SET = new Set<string>(EDITABLE_FIELDS);

function errorMessage(error: any, fallback: string): string {
  return error?.response?.data?.message || fallback;
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-PH');
}

export function SignatureImage({ contractId, type }: { contractId: number; type: 'scholar' | 'director' | 'endorser' | 'approver' }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;
    let active = true;
    api.get(`scholarship/contracts/${contractId}/signature`, { params: { type }, responseType: 'blob' })
      .then((response) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(response.data);
        setSrc(objectUrl);
      })
      .catch(() => setSrc(null));

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [contractId, type]);

  if (!src) return null;

  return (
    <img
      src={src}
      alt={`${type[0].toUpperCase()}${type.slice(1)} e-signature`}
      className="!h-12 !w-auto max-w-full object-contain"
    />
  );
}

interface ScholarshipContractDocumentProps {
  contract: ScholarshipContract;
  role: 'director' | 'scholar' | 'trainee';
  readOnly?: boolean;
  onChanged: () => void;
}

// The scholarship form and contract as a document. Fields are editable until the scholar signs the evaluated form.
// Order: evaluation sets the percentage, the scholar signs, then the director signs.
export function ScholarshipContractDocument({ contract, role, readOnly = false, onChanged }: ScholarshipContractDocumentProps) {
  const editable = !readOnly && (contract.status === 'evaluation_scheduled' || (contract.status === 'evaluated' && !contract.signature_path));
  const isSigner = role === 'scholar' || role === 'trainee';
  const canScholarSign = !readOnly && isSigner && contract.status === 'evaluated' && !contract.signature_path;
  const canDirectorSign = !readOnly && role === 'director' && contract.status === 'evaluated' && Boolean(contract.signature_path) && !contract.director_signature_path;

  const [draft, setDraft] = useState<Partial<Record<EditableField, string>>>({});
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const paperRef = useRef<HTMLDivElement>(null);
  const canPrint = contract.status === 'completed'
    && Boolean(contract.signature_path && contract.director_signature_path && contract.endorser_signature_path && contract.approver_signature_path);

  const printContract = () => {
    const paper = paperRef.current;
    if (!paper) return;
    const printableWidthPx = 700;
    const printableHeightPx = 1020;
    const fitScale = Math.min(1, printableWidthPx / paper.offsetWidth, printableHeightPx / paper.offsetHeight);
    paper.style.zoom = String(fitScale);
    paper.classList.add('contract-printing');
    document.body.classList.add('contract-print-active');
    window.print();
    document.body.classList.remove('contract-print-active');
    paper.classList.remove('contract-printing');
    paper.style.zoom = '';
  };

  if (!contract.form_snapshot) {
    return <p className="text-sm text-slate-500">The form is generated once the evaluation is scheduled.</p>;
  }

  const snapshot = contract.form_snapshot;
  const valueOf = (key: string): string => {
    if (EDITABLE_SET.has(key) && key in draft) return draft[key as EditableField] ?? '';
    const stored = snapshot[key] ?? '';
    if (key === 'department') return DEPARTMENT_LABELS[stored.toLowerCase()] ?? stored;
    if (key === 'mobile_phone') return formatMobilePhone(stored);
    return stored;
  };
  const hasDraft = Object.keys(draft).length > 0;

  const saveForm = async () => {
    setBusy(true);
    try {
      const payload = Object.fromEntries(EDITABLE_FIELDS.map((key) => [key, valueOf(key) || null]));
      await api.patch(`scholarship/contracts/${contract.id}/form`, payload);
      setDraft({});
      toast.success('Form saved.');
      onChanged();
    } catch (error) {
      toast.error(errorMessage(error, 'Failed to save the form.'));
    } finally {
      setBusy(false);
    }
  };

  const submitSignature = async (path: string, successMessage: string) => {
    if (!file) {
      toast.error('Choose your e-signature image (PNG or JPG) first.');
      return;
    }
    const formData = new FormData();
    formData.append('signature', file);
    setBusy(true);
    try {
      await api.post(path, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
      setFile(null);
      toast.success(successMessage);
      onChanged();
    } catch (error) {
      toast.error(errorMessage(error, 'Failed to save the signature.'));
    } finally {
      setBusy(false);
    }
  };

  const renderValue = (key: string) =>
    EDITABLE_SET.has(key) && editable ? (
      <Input
        aria-label={key}
        className="h-7 rounded-none border-0 border-b border-slate-400 px-1 text-xs shadow-none focus-visible:ring-0"
        value={valueOf(key)}
        onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))}
      />
    ) : (
      <span>{valueOf(key)}</span>
    );

  const studentName = valueOf('name') || contract.user?.name || '';
  const studentNumber = valueOf('student_number');
  const college = valueOf('department');

  return (
    <div className="space-y-3">
      <p className={`text-xs font-semibold ${editable ? 'text-indigo-700' : 'text-slate-500'}`}>
        {editable
          ? 'Editable until the scholar signs the evaluated form.'
          : contract.signature_path
            ? `Locked. Signed by the scholar on ${formatDate(contract.signed_at)}.`
            : 'Not editable at this stage.'}
      </p>

      <div ref={paperRef} className="mx-auto max-w-[760px] space-y-5 border border-slate-300 bg-white p-6 text-[13px] text-black shadow-sm">
        <table className="w-full border-collapse border border-slate-400 text-center text-xs">
          <tbody>
            <tr>
              <td className="w-[20%] border border-slate-400 p-2" rowSpan={2}>
                <img src={uncLogo} alt="University of Nueva Caceres seal" className="mx-auto h-20 object-contain" />
              </td>
              <td className="border border-slate-400 p-1 font-bold">UNIVERSITY OF NUEVA CACERES</td>
              <td className="w-[22%] border border-slate-400 p-1 text-left" rowSpan={2}>
                Doc. Control No.:<br />UNC-FM-SG-03
              </td>
            </tr>
            <tr>
              <td className="border border-slate-400 p-1">
                <div>Non-Academic Scholarship</div>
                <div>Form</div>
                <div>Scholarship and Student Financial Grants Office</div>
              </td>
            </tr>
          </tbody>
        </table>

        <table className="w-full border-collapse border border-slate-400 text-xs">
          <tbody>
            {FIELD_ROWS.map(([[leftKey, leftLabel], [rightKey, rightLabel]]) => (
              <tr key={leftKey}>
                <td className="w-[16%] border border-slate-400 bg-slate-50 p-1.5 font-semibold">{leftLabel}</td>
                <td className="w-[34%] border border-slate-400 p-1.5">{renderValue(leftKey)}</td>
                <td className="w-[16%] border border-slate-400 bg-slate-50 p-1.5 font-semibold">{rightLabel}</td>
                <td className="w-[34%] border border-slate-400 p-1.5">{renderValue(rightKey)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <p className="text-xs leading-relaxed">
          I hereby certify that the above information is true and correct. Any misrepresentation of facts will render this form invalid.
          I also allow the University of Nueva Caceres to use the said information for legitimate purposes especially in relation to my
          scholarship and allow the processing of the said information by authorized personnel in accordance with the Data Privacy Law.
        </p>

        <div className="grid grid-cols-2 gap-6 pt-2 text-xs">
          <div className="space-y-1">
            <div className="flex h-16 items-end justify-center border-b border-black">
              <SignatureImage contractId={contract.id} type="scholar" />
            </div>
            <div>Signature of Scholar / Parent / Guardian:</div>
            <div>Date: {formatDate(contract.signed_at)}</div>
          </div>
          <div className="space-y-3">
            <div className="space-y-1">
              <div>Endorsed by:</div>
              <div className="flex h-16 items-end justify-center border-b border-black">
                <SignatureImage contractId={contract.id} type="director" />
              </div>
              <div>{contract.directorSigner?.display_name ?? contract.directorSigner?.name ?? contract.evaluator?.display_name ?? contract.evaluator?.name ?? ''}</div>
              <div className="text-[11px] text-slate-600">Director</div>
            </div>
            <div className="space-y-1">
              <div className="flex h-16 items-end justify-center border-b border-black">
                <SignatureImage contractId={contract.id} type="endorser" />
              </div>
              <div>{contract.endorser?.display_name ?? contract.endorser?.name ?? ''}</div>
              <div className="text-[11px] text-slate-600">Head, Cultural and Performing Arts</div>
            </div>
          </div>
        </div>

        <table className="w-full border-collapse border border-slate-400 text-xs">
          <tbody>
            <tr>
              <td className="w-[25%] border border-slate-400 p-2 align-top font-semibold">
                % of Scholarship:
                <div className="pt-1 text-sm font-normal">
                  {contract.scholarship_percentage !== null ? `${contract.scholarship_percentage}%` : ''}
                </div>
              </td>
              <td className="border border-slate-400 p-2 align-top font-semibold">
                Approved by SSFGO Director:
                <div className="flex h-16 items-end justify-center overflow-hidden">
                  <SignatureImage contractId={contract.id} type="approver" />
                </div>
                <div className="pt-1 font-normal">{contract.approver?.display_name ?? contract.approver?.name ?? ''}</div>
              </td>
              <td className="w-[22%] border border-slate-400 p-2 align-top font-semibold">
                Date: <span className="font-normal">{formatDate(contract.approved_at)}</span>
              </td>
            </tr>
          </tbody>
        </table>

        <div className="space-y-3 border-t border-dashed border-slate-400 pt-5 text-xs leading-relaxed">
          <p className="text-center text-sm font-bold">SCHOLARSHIP CONTRACT</p>
          <p className="indent-8">
            As a recipient of the Scholarship Program of the University of Nueva Caceres, I, <strong>{studentName}</strong>, with
            Student Number <strong>{studentNumber}</strong>, enrolled in the College of <strong>{college}</strong>, agree to the
            following policies, guidelines and conditions of my scholarship.
          </p>
          <ol className="list-decimal space-y-1 pl-8">
            {POLICIES.map((policy) => (
              <li key={policy}>{policy}</li>
            ))}
          </ol>
        </div>

        <div className="grid grid-cols-2 gap-6 pt-4 text-center text-xs">
          <div className="space-y-1">
            <p className="font-bold">CONFORME:</p>
            <div className="flex h-16 items-end justify-center border-b border-black">
              <SignatureImage contractId={contract.id} type="scholar" />
            </div>
            <div>Signature of Scholar / Parent / Guardian</div>
            <div>Date: {formatDate(contract.signed_at)}</div>
          </div>
          <div className="space-y-1">
            <p className="font-bold">Approved by SSFGO Director:</p>
            <div className="flex h-16 items-end justify-center border-b border-black">
              <SignatureImage contractId={contract.id} type="approver" />
            </div>
            <div>{contract.approver?.display_name ?? contract.approver?.name ?? ''}</div>
            <div>Date: {formatDate(contract.approved_at)}</div>
          </div>
        </div>
      </div>

      {editable && hasDraft && (
        <div className="flex justify-center">
          <Button size="sm" disabled={busy} onClick={() => void saveForm()}>
            {busy ? 'Saving…' : 'Save form changes'}
          </Button>
        </div>
      )}

      {contract.status === 'lapsed' && (
        <p className="text-center text-sm font-medium text-red-600">This scholarship has lapsed.</p>
      )}

      {(canScholarSign || canDirectorSign) && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Input
            type="file"
            accept="image/png,image/jpeg"
            aria-label={canScholarSign ? 'Upload e-signature' : 'Upload director e-signature'}
            className="max-w-xs"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
          {canScholarSign && (
            <Button size="sm" disabled={busy} onClick={() => void submitSignature(`scholarship/contracts/${contract.id}/sign`,             'Contract signed. It now goes to the director for signature.')}>
              Sign contract
            </Button>
          )}
          {canDirectorSign && (
                        <Button size="sm" disabled={busy} onClick={() => void submitSignature(`scholarship/contracts/${contract.id}/director-sign`, 'Director signature saved. The form now goes to the Cultural Arts Head for endorsement.')}>
              Sign as director
            </Button>
          )}
        </div>
      )}

      {canPrint && (
        <div className="flex justify-center">
          <Button size="sm" variant="outline" onClick={printContract}>
            Print / Save as PDF
          </Button>
        </div>
      )}
    </div>
  );
}
