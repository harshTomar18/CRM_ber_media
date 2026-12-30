import React from 'react';
import { StatusBadge } from '../../../components/ui/Badge';

const TONES = {
  draft: 'slate',
  pending_approval: 'amber',
  changes_requested: 'amber',
  approved: 'blue',
  sent: 'indigo',
  viewed: 'purple',
  accepted: 'green',
  rejected: 'red',
  expired: 'red',
  withdrawn: 'slate',
};

const LABELS = {
  draft: 'Draft',
  pending_approval: 'Pending Approval',
  changes_requested: 'Changes Requested',
  approved: 'Approved',
  sent: 'Sent',
  viewed: 'Viewed',
  accepted: 'Accepted',
  rejected: 'Rejected',
  expired: 'Expired',
  withdrawn: 'Withdrawn',
};

export function ProposalStatusBadge({ status }) {
  const key = String(status || 'draft').toLowerCase();
  return <StatusBadge tone={TONES[key] || 'slate'}>{LABELS[key] || key}</StatusBadge>;
}
