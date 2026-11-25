const parseProfileDate = (value: string | Date): Date | null => {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;

  const raw = String(value).trim();
  if (!raw) return null;

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    const parsed = new Date(year, month - 1, day);
    return parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day
      ? parsed
      : null;
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const calculateAgeFromBirthdate = (birthdate?: string | null, today = new Date()): number | null => {
  if (!birthdate) return null;
  const dateOfBirth = parseProfileDate(birthdate);
  if (!dateOfBirth || dateOfBirth.getTime() > today.getTime()) return null;

  let age = today.getFullYear() - dateOfBirth.getFullYear();
  if (
    today.getMonth() < dateOfBirth.getMonth()
    || (today.getMonth() === dateOfBirth.getMonth() && today.getDate() < dateOfBirth.getDate())
  ) {
    age -= 1;
  }

  return age >= 0 ? age : null;
};

export const formatProfileDate = (value?: string | Date | null): string => {
  if (!value) return '';
  const parsed = parseProfileDate(value);
  return parsed
    ? parsed.toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })
    : '';
};

export const toProfileDateInputValue = (value?: string | Date | null): string => {
  if (!value) return '';
  const raw = String(value).trim();
  const dateOnly = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (dateOnly) return parseProfileDate(dateOnly[1]) ? dateOnly[1] : '';

  const parsed = parseProfileDate(value);
  if (!parsed) return '';
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
