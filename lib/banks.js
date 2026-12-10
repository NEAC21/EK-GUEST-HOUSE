// Banks and wallets that verify.et can check. Safe to import in the browser (no secrets).
// `extra` is one more thing the guest must type for that bank.
export const BANKS = {
  telebirr: { label: 'Telebirr', ref: 'Transaction number (example: DET8FJGUJ4)' },
  cbe: { label: 'Commercial Bank of Ethiopia (CBE)', ref: 'Receipt ID or receipt link' },
  boa: { label: 'Bank of Abyssinia', ref: 'Reference number', extra: { key: 'suffix', label: 'Last 5 digits of the account you paid from', pattern: /^\d{5}$/ } },
  mpesa: { label: 'M-Pesa', ref: 'Transaction number' },
  cbebirr: { label: 'CBE Birr', ref: 'Receipt number', extra: { key: 'phone', label: 'Phone number you paid from', pattern: /^[+\d][\d\s-]{8,14}$/ } },
  dashen: { label: 'Dashen Bank', ref: 'Reference number' },
  awash: { label: 'Awash Bank', ref: 'Reference number' },
  siinqee: { label: 'Siinqee Bank', ref: 'Reference number' },
  kaafiebirr: { label: 'Kaafi E-Birr', ref: 'Reference number or receipt link' },
  coopayebirr: { label: 'Coopay E-Birr', ref: 'Receipt link or token' },
};
export const BANK_IDS = Object.keys(BANKS);
export const bankLabel = (id) => BANKS[id]?.label || id;
