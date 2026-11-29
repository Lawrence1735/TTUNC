const padDatePart = (value: number): string => String(value).padStart(2, '0');

export const getLocalDateKey = (date = new Date()): string =>
  `${date.getFullYear()}-${padDatePart(date.getMonth() + 1)}-${padDatePart(date.getDate())}`;

const parseLocalDate = (dateKey: string): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;

  const [, yearValue, monthValue, dayValue] = match;
  const date = new Date(Number(yearValue), Number(monthValue) - 1, Number(dayValue), 12);
  if (
    date.getFullYear() !== Number(yearValue)
    || date.getMonth() !== Number(monthValue) - 1
    || date.getDate() !== Number(dayValue)
  ) {
    return null;
  }

  return date;
};

export const formatTrainingDate = (
  dateKey: string,
  options: Intl.DateTimeFormatOptions,
  locale = 'en-US',
): string => {
  const date = parseLocalDate(dateKey);
  return date
    ? date.toLocaleDateString(locale, options)
    : dateKey;
};

export const generateTrainingDateKeys = (
  startDate: string,
  endDate: string,
  trainingDays: string[],
): string[] => {
  const currentDate = parseLocalDate(startDate);
  const end = parseLocalDate(endDate);
  if (!currentDate || !end) throw new Error('Please enter valid start and end dates.');
  if (startDate > endDate) throw new Error('Start date must be before or equal to end date.');

  const generated: string[] = [];
  while (getLocalDateKey(currentDate) <= endDate) {
    const weekday = currentDate.toLocaleDateString('en-US', { weekday: 'long' });
    if (trainingDays.includes(weekday)) generated.push(getLocalDateKey(currentDate));
    currentDate.setDate(currentDate.getDate() + 1);
  }

  return generated;
};
