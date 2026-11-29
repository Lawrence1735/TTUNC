import { Search } from './icons';

interface SearchFieldProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel?: string;
  width?: string;
}

export function SearchField({ id, value, onChange, placeholder, ariaLabel, width = '420px' }: SearchFieldProps) {
  return (
    <div style={{ position: 'relative', width, maxWidth: '100%' }}>
      <Search style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', width: 13, height: 13, color: '#94A3B8', pointerEvents: 'none', zIndex: 10 }} />
      <input
        id={id}
        type="text"
        aria-label={ariaLabel ?? placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ width: '100%', boxSizing: 'border-box', height: 42, paddingLeft: 36, paddingRight: 12, borderRadius: 10, border: '1px solid #CBD5E1', background: '#F8FAFC', fontSize: 14, color: '#0F172A', outline: 'none' }}
      />
    </div>
  );
}

interface FilterSelectOption {
  value: string;
  label: string;
}

interface FilterSelectProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: FilterSelectOption[];
  width?: number;
}

export function FilterSelect({ id, label, value, onChange, options, width = 180 }: FilterSelectProps) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', whiteSpace: 'nowrap', marginLeft: 'auto', maxWidth: '100%' }}>
      <label htmlFor={id} style={{ fontSize: 12, fontWeight: 600, color: '#475569', whiteSpace: 'nowrap' }}>{label}</label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width,
          maxWidth: '100%',
          minWidth: 0,
          height: 42,
          padding: '8px 12px',
          paddingRight: 24,
          borderRadius: 6,
          border: '1px solid #E2E8F0',
          background: '#F8FAFC',
          fontSize: 12,
          fontWeight: 500,
          color: '#0F172A',
          cursor: 'pointer',
          appearance: 'none',
          backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%2394A3B8' d='M6 9L1 4h10z'/%3E%3C/svg%3E")`,
          backgroundRepeat: 'no-repeat',
          backgroundPosition: 'right 8px center',
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </div>
  );
}
