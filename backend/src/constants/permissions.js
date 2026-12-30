const { ROLES } = require('./roles');

const PERMISSIONS = Object.freeze({
  USERS_READ: 'users:read',
  USERS_MANAGE: 'users:manage',
  WEBSITES_READ: 'websites:read',
  WEBSITES_MANAGE: 'websites:manage',
  LEADS_READ: 'leads:read',
  LEADS_CREATE: 'leads:create',
  LEADS_UPDATE: 'leads:update',
  LEADS_DELETE: 'leads:delete',
  LEADS_ASSIGN: 'leads:assign',
  LEADS_IMPORT: 'leads:import',
  LEADS_EXPORT: 'leads:export',
  STAGES_READ: 'stages:read',
  STAGES_MANAGE: 'stages:manage',
  FOLLOWUPS_READ: 'followups:read',
  FOLLOWUPS_MANAGE: 'followups:manage',
  REPORTS_READ: 'reports:read',
  SETTINGS_READ: 'settings:read',
  SETTINGS_MANAGE: 'settings:manage',
  INTEGRATIONS_READ: 'integrations:read',
  AUDIT_READ: 'audit:read',
  NOTIFICATIONS_READ: 'notifications:read',
  COMM_SEND: 'comm:send',
  COMM_READ: 'comm:read',
  COMM_RETRY: 'comm:retry',
  COMM_TEMPLATES_READ: 'comm:templates:read',
  COMM_TEMPLATES_MANAGE: 'comm:templates:manage',
  COMM_PROVIDERS_MANAGE: 'comm:providers:manage',
  COMM_REPORTS_READ: 'comm:reports:read',
  CATALOG_READ: 'catalog:read',
  CATALOG_MANAGE: 'catalog:manage',
  PROPOSALS_READ: 'proposals:read',
  PROPOSALS_CREATE: 'proposals:create',
  PROPOSALS_UPDATE: 'proposals:update',
  PROPOSALS_DELETE: 'proposals:delete',
  PROPOSALS_APPROVE: 'proposals:approve',
  PROPOSALS_SEND: 'proposals:send',
  PROPOSALS_REPORTS: 'proposals:reports',
  PROPOSAL_TEMPLATES_READ: 'proposal_templates:read',
  PROPOSAL_TEMPLATES_MANAGE: 'proposal_templates:manage',

  // Phase 4: Deal Pipeline
  DEALS_VIEW: 'deals.view',
  DEALS_CREATE: 'deals.create',
  DEALS_EDIT: 'deals.edit',
  DEALS_ASSIGN: 'deals.assign',
  DEALS_CHANGE_STAGE: 'deals.change_stage',
  DEALS_MARK_WON: 'deals.mark_won',
  DEALS_MARK_LOST: 'deals.mark_lost',
  DEALS_REOPEN: 'deals.reopen',
  DEALS_VIEW_REPORTS: 'deals.view_reports',
  DEALS_MANAGE_STAGES: 'deals.manage_stages',

  // Phase 5: Invoicing & Billing
  INVOICES_VIEW: 'invoices.view',
  INVOICES_CREATE: 'invoices.create',
  INVOICES_EDIT: 'invoices.edit',
  INVOICES_SEND: 'invoices.send',
  INVOICES_DOWNLOAD: 'invoices.download',
  INVOICES_CANCEL: 'invoices.cancel',
  INVOICES_CREATE_CREDIT_NOTE: 'invoices.create_credit_note',
  INVOICES_APPROVE: 'invoices.approve',
  INVOICES_VIEW_REPORTS: 'invoices.view_reports',

  // Phase 6: Payment Management
  PAYMENTS_VIEW: 'payments.view',
  PAYMENTS_RECORD: 'payments.record',
  PAYMENTS_VERIFY: 'payments.verify',
  PAYMENTS_EDIT: 'payments.edit',
  PAYMENTS_REFUND: 'payments.refund',
  PAYMENTS_DOWNLOAD_RECEIPT: 'payments.download_receipt',
  PAYMENTS_VIEW_REPORTS: 'payments.view_reports',
});

// Configurable permission metadata exposed to Admin UI (Settings -> Roles & Permissions)
const CONFIGURABLE_PERMISSION_GROUPS = Object.freeze([
  {
    key: 'deals',
    label: 'Deal Pipeline',
    description: 'Controls access to deals, stages, pipeline reports, and win/loss workflows.',
    permissions: [
      { key: PERMISSIONS.DEALS_VIEW, label: 'View Deals', description: 'View deals within authorized scope' },
      { key: PERMISSIONS.DEALS_CREATE, label: 'Create Deals', description: 'Create manual deals or convert accepted proposals' },
      { key: PERMISSIONS.DEALS_EDIT, label: 'Edit Deals', description: 'Update deal details, close dates, and notes' },
      { key: PERMISSIONS.DEALS_ASSIGN, label: 'Assign Deals', description: 'Reassign deal ownership within scope' },
      { key: PERMISSIONS.DEALS_CHANGE_STAGE, label: 'Change Stage', description: 'Move deals across active pipeline stages' },
      { key: PERMISSIONS.DEALS_MARK_WON, label: 'Mark Won', description: 'Close deals as Won' },
      { key: PERMISSIONS.DEALS_MARK_LOST, label: 'Mark Lost', description: 'Close deals as Lost with a reason' },
      { key: PERMISSIONS.DEALS_REOPEN, label: 'Reopen Deals', description: 'Reopen terminal Won/Lost deals' },
      { key: PERMISSIONS.DEALS_VIEW_REPORTS, label: 'View Reports', description: 'View deal pipeline analytics and reports' },
      { key: PERMISSIONS.DEALS_MANAGE_STAGES, label: 'Manage Stages', description: 'Create, edit, and reorder deal pipeline stages' },
    ],
  },
  {
    key: 'invoices',
    label: 'Invoicing & Billing',
    description: 'Admin-controlled access to invoices, approvals, credit notes, and billing reports.',
    permissions: [
      { key: PERMISSIONS.INVOICES_VIEW, label: 'View Invoices', description: 'View invoices within authorized scope' },
      { key: PERMISSIONS.INVOICES_CREATE, label: 'Create Invoices', description: 'Create draft invoices from deals, clients, proposals, or manually' },
      { key: PERMISSIONS.INVOICES_EDIT, label: 'Edit Draft Invoices', description: 'Modify draft invoices before issuance' },
      { key: PERMISSIONS.INVOICES_APPROVE, label: 'Approve / Issue Invoices', description: 'Approve pending invoices and issue finalized invoices' },
      { key: PERMISSIONS.INVOICES_SEND, label: 'Send Invoices', description: 'Email invoice PDFs through the Email Center' },
      { key: PERMISSIONS.INVOICES_DOWNLOAD, label: 'Download Invoice PDF', description: 'Download invoice PDF documents' },
      { key: PERMISSIONS.INVOICES_CANCEL, label: 'Cancel Invoices', description: 'Cancel invoices while preserving number history' },
      { key: PERMISSIONS.INVOICES_CREATE_CREDIT_NOTE, label: 'Create Credit Notes', description: 'Issue credit notes against issued invoices' },
      { key: PERMISSIONS.INVOICES_VIEW_REPORTS, label: 'View Invoice Reports', description: 'Access billing dashboard and invoice metrics' },
    ],
  },
  {
    key: 'payments',
    label: 'Payments & Receipts',
    description: 'Admin-controlled access to payment recording, verification, refunds, and receipts.',
    permissions: [
      { key: PERMISSIONS.PAYMENTS_VIEW, label: 'View Payments', description: 'View payments within authorized scope' },
      { key: PERMISSIONS.PAYMENTS_RECORD, label: 'Record Payments', description: 'Record manual payments and allocations' },
      { key: PERMISSIONS.PAYMENTS_VERIFY, label: 'Verify Payments', description: 'Verify, complete, fail, or reverse pending payments' },
      { key: PERMISSIONS.PAYMENTS_EDIT, label: 'Edit Payments', description: 'Update pending payment metadata and notes' },
      { key: PERMISSIONS.PAYMENTS_REFUND, label: 'Issue Refunds', description: 'Record controlled refunds referencing completed payments' },
      { key: PERMISSIONS.PAYMENTS_DOWNLOAD_RECEIPT, label: 'Download Receipts', description: 'Download and email payment receipt PDFs' },
      { key: PERMISSIONS.PAYMENTS_VIEW_REPORTS, label: 'View Financial Reports', description: 'Access payment dashboard and collection metrics' },
    ],
  },
]);

const CONFIGURABLE_PERMISSION_KEYS = Object.freeze(
  CONFIGURABLE_PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => p.key))
);

// Core permissions that can NEVER be removed from ADMIN (prevents accidental lockout)
const LOCKED_ADMIN_PERMISSIONS = Object.freeze([
  PERMISSIONS.USERS_READ,
  PERMISSIONS.USERS_MANAGE,
  PERMISSIONS.SETTINGS_READ,
  PERMISSIONS.SETTINGS_MANAGE,
  PERMISSIONS.AUDIT_READ,
  PERMISSIONS.DEALS_VIEW,
  PERMISSIONS.DEALS_MANAGE_STAGES,
  PERMISSIONS.INVOICES_VIEW,
  PERMISSIONS.PAYMENTS_VIEW,
]);

const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.ADMIN]: Object.values(PERMISSIONS),
  [ROLES.SALES_MANAGER]: [
    PERMISSIONS.USERS_READ,
    PERMISSIONS.WEBSITES_READ,
    PERMISSIONS.LEADS_READ,
    PERMISSIONS.LEADS_CREATE,
    PERMISSIONS.LEADS_UPDATE,
    PERMISSIONS.LEADS_ASSIGN,
    PERMISSIONS.STAGES_READ,
    PERMISSIONS.FOLLOWUPS_READ,
    PERMISSIONS.FOLLOWUPS_MANAGE,
    PERMISSIONS.REPORTS_READ,
    PERMISSIONS.NOTIFICATIONS_READ,
    PERMISSIONS.COMM_SEND,
    PERMISSIONS.COMM_READ,
    PERMISSIONS.COMM_RETRY,
    PERMISSIONS.COMM_TEMPLATES_READ,
    PERMISSIONS.COMM_REPORTS_READ,
    PERMISSIONS.CATALOG_READ,
    PERMISSIONS.PROPOSALS_READ,
    PERMISSIONS.PROPOSALS_CREATE,
    PERMISSIONS.PROPOSALS_UPDATE,
    PERMISSIONS.PROPOSALS_APPROVE,
    PERMISSIONS.PROPOSALS_SEND,
    PERMISSIONS.PROPOSALS_REPORTS,
    PERMISSIONS.PROPOSAL_TEMPLATES_READ,
    // Phase 4 default ON for managers within team/website scope
    PERMISSIONS.DEALS_VIEW,
    PERMISSIONS.DEALS_CREATE,
    PERMISSIONS.DEALS_EDIT,
    PERMISSIONS.DEALS_ASSIGN,
    PERMISSIONS.DEALS_CHANGE_STAGE,
    PERMISSIONS.DEALS_MARK_WON,
    PERMISSIONS.DEALS_MARK_LOST,
    PERMISSIONS.DEALS_REOPEN,
    PERMISSIONS.DEALS_VIEW_REPORTS,
    // Phase 5 & 6 default OFF until Admin explicitly grants
  ],
  [ROLES.SALESPERSON]: [
    PERMISSIONS.WEBSITES_READ,
    PERMISSIONS.LEADS_READ,
    PERMISSIONS.LEADS_CREATE,
    PERMISSIONS.LEADS_UPDATE,
    PERMISSIONS.STAGES_READ,
    PERMISSIONS.FOLLOWUPS_READ,
    PERMISSIONS.FOLLOWUPS_MANAGE,
    PERMISSIONS.REPORTS_READ,
    PERMISSIONS.NOTIFICATIONS_READ,
    PERMISSIONS.COMM_SEND,
    PERMISSIONS.COMM_READ,
    PERMISSIONS.COMM_TEMPLATES_READ,
    PERMISSIONS.CATALOG_READ,
    PERMISSIONS.PROPOSALS_READ,
    PERMISSIONS.PROPOSALS_CREATE,
    PERMISSIONS.PROPOSALS_UPDATE,
    PERMISSIONS.PROPOSALS_SEND,
    PERMISSIONS.PROPOSAL_TEMPLATES_READ,
    // Phase 4 default ON for own assigned deals
    PERMISSIONS.DEALS_VIEW,
    PERMISSIONS.DEALS_CREATE,
    PERMISSIONS.DEALS_EDIT,
    PERMISSIONS.DEALS_CHANGE_STAGE,
    PERMISSIONS.DEALS_MARK_WON,
    PERMISSIONS.DEALS_MARK_LOST,
    // Phase 5 & 6 default OFF until Admin explicitly grants
  ],
});

function hasPermission(role, permission) {
  const list = ROLE_PERMISSIONS[role] || [];
  return list.includes(permission);
}

module.exports = {
  PERMISSIONS,
  ROLE_PERMISSIONS,
  CONFIGURABLE_PERMISSION_GROUPS,
  CONFIGURABLE_PERMISSION_KEYS,
  LOCKED_ADMIN_PERMISSIONS,
  hasPermission,
};
