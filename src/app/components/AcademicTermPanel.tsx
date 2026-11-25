import { useEffect, useState } from 'react';
import {
  getAllSemesters,
  getCurrentSemester,
  loadAcademicTerm,
  setCurrentAcademicTerm,
  formatSemesterDisplay,
} from '../services/SemesterService';

export function AcademicTermPanel() {
  const [semesterKey, setSemesterKey] = useState('');
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [, setVersion] = useState(0);

  useEffect(() => {
    loadAcademicTerm()
      .then(() => {
        const current = getCurrentSemester();
        setSemesterKey(current.key);
        if (current.year) setYear(current.year);
        setVersion((v) => v + 1);
      })
      .catch(() => setMessage({ type: 'error', text: 'Could not load the academic term.' }));
  }, []);

  const current = getCurrentSemester();
  const semesters = getAllSemesters();

  const handleSave = async () => {
    if (!semesterKey || !Number.isInteger(year)) return;
    setSaving(true);
    setMessage(null);
    try {
      await setCurrentAcademicTerm(semesterKey, year);
      setVersion((v) => v + 1);
      setMessage({ type: 'success', text: 'Current academic term updated.' });
    } catch {
      setMessage({ type: 'error', text: 'Could not update the academic term.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-lg border border-[#E2E8F0] p-6 max-w-xl">
      <h2 className="text-lg font-semibold text-[#0F172A] mb-1">Academic Term</h2>
      <p className="text-sm text-[#64748B] mb-4">
        Current term: <span className="font-medium text-[#0F172A]">
          {current.key === 'unknown' ? 'Not set' : formatSemesterDisplay(current)}
        </span>
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="flex flex-col gap-1 text-sm text-[#0F172A]">
          Semester
          <select
            value={semesterKey}
            onChange={(e) => setSemesterKey(e.target.value)}
            className="border border-[#E2E8F0] rounded-md px-3 py-2"
          >
            {semesters.map((sem) => (
              <option key={sem.key} value={sem.key}>{sem.name}</option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-sm text-[#0F172A]">
          Year
          <input
            type="number"
            min={2000}
            max={2100}
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="border border-[#E2E8F0] rounded-md px-3 py-2"
          />
        </label>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !semesterKey}
          className="px-4 py-2 rounded-md bg-[#7A1E1E] text-white text-sm font-medium disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Set as current term'}
        </button>
        {message && (
          <span className={`text-sm ${message.type === 'success' ? 'text-green-700' : 'text-red-700'}`} role="status">
            {message.text}
          </span>
        )}
      </div>
    </div>
  );
}
