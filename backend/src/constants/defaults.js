// System-level default pipeline stage definitions (not business data).
// Inserted only during explicit initial setup or Admin initialization action.
const DEFAULT_PIPELINE_STAGES = Object.freeze([
  { name: 'New', slug: 'new', color: '#2563EB', order: 0, isDefault: true, isWon: false, isLost: false, isSystem: true },
  { name: 'In Progress', slug: 'in-progress', color: '#7C3AED', order: 1, isDefault: false, isWon: false, isLost: false, isSystem: true },
  { name: 'Proposal Sent', slug: 'proposal-sent', color: '#D97706', order: 2, isDefault: false, isWon: false, isLost: false, isSystem: true },
  { name: 'Won', slug: 'won', color: '#16A34A', order: 3, isDefault: false, isWon: true, isLost: false, isSystem: true },
  { name: 'Lost', slug: 'lost', color: '#DC2626', order: 4, isDefault: false, isWon: false, isLost: true, isSystem: true },
]);

const DEFAULT_SYSTEM_SETTINGS = Object.freeze({
  duplicateWindowHours: 24,
  currencyCode: 'USD',
  timezone: 'UTC',
  leadNotAnsweredHours: 24,
  allowSalespersonManualLeads: true,
  companyName: '',
  companyEmail: '',
  companyPhone: '',
  companyAddress: '',
  companyWebsite: '',
  bankBeneficiaryName: '',
  bankName: '',
  bankAccountNumber: '',
  bankAccountType: '',
  bankIfscCode: '',
  bankSwiftCode: '',
  billingEmail: '',
  gstin: '',
  signatoryName: '',
  signatoryDesignation: '',
});

const MAX_PAGE_LIMIT = 100;
const DEFAULT_PAGE_LIMIT = 20;

module.exports = {
  DEFAULT_PIPELINE_STAGES,
  DEFAULT_SYSTEM_SETTINGS,
  MAX_PAGE_LIMIT,
  DEFAULT_PAGE_LIMIT,
};
