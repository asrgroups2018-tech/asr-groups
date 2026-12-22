import { Customer } from '@/lib/types';

export interface CountryCodeOption {
  value: string;
  label: string;
  triggerLabel: string;
}

export const COUNTRY_CODE_OPTIONS: CountryCodeOption[] = [
  { value: '+91', label: '+91 (India)', triggerLabel: '+91' },
  { value: '+971', label: '+971 (UAE)', triggerLabel: '+971' },
  { value: '+1', label: '+1 (US / Canada)', triggerLabel: '+1' },
  { value: '+44', label: '+44 (UK)', triggerLabel: '+44' },
  { value: '+65', label: '+65 (Singapore)', triggerLabel: '+65' },
  { value: '+60', label: '+60 (Malaysia)', triggerLabel: '+60' },
  { value: '+61', label: '+61 (Australia)', triggerLabel: '+61' },
  { value: '+966', label: '+966 (Saudi Arabia)', triggerLabel: '+966' },
  { value: '+974', label: '+974 (Qatar)', triggerLabel: '+974' },
  { value: '+965', label: '+965 (Kuwait)', triggerLabel: '+965' },
  { value: '+968', label: '+968 (Oman)', triggerLabel: '+968' },
  { value: '+94', label: '+94 (Sri Lanka)', triggerLabel: '+94' },
  { value: '+49', label: '+49 (Germany)', triggerLabel: '+49' },
  { value: '+33', label: '+33 (France)', triggerLabel: '+33' },
  { value: '+81', label: '+81 (Japan)', triggerLabel: '+81' },
];

export function formatCustomerPhone(customer: Pick<Customer, 'phoneCountryCode' | 'phone'>): string {
  const num = String(customer.phone || '').trim();
  if (!num) return '';
  const code = String(customer.phoneCountryCode || '').trim();
  if (!code || num.startsWith('+')) return num;
  return `${code} ${num}`;
}
