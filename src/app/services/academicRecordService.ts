import { api } from './api';

export interface AcademicRecord {
  id: number;
  user_id: number;
  student_id: string;
  semester: string;
  year: number;
  course: string | null;
  gpa: number | null;
  grades: Record<string, string | number>;
  source_file: string | null;
  imported_by: number;
  created_at: string;
  updated_at?: string;
  user?: {
    id: number;
    name: string;
    student_id: string;
    talent_group?: string | null;
    talent_group_id?: number | null;
  };
  importer?: { id: number; name: string };
}

const academicRecordService = {
  list: () =>
    api.get<{ data: AcademicRecord[] }>('academic-records').then((response) => response.data.data),

  importCsv: (file: File, gradeRequestId?: number) => {
    const form = new FormData();
    form.append('file', file);
    if (gradeRequestId !== undefined) {
      form.append('grade_request_id', String(gradeRequestId));
    }
    return api.post<{
      message: string;
      batch_id: string;
      data: AcademicRecord[];
    }>('academic-records/import', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then((response) => response.data);
  },
};

export default academicRecordService;