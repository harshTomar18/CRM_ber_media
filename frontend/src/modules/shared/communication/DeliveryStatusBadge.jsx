import React from 'react';
import { StatusBadge } from '../../../components/ui/Badge';

const COMM_TONE = {
  queued: 'slate',
  processing: 'blue',
  accepted: 'indigo',
  sent: 'blue',
  delivered: 'green',
  read: 'purple',
  failed: 'red',
  bounced: 'red',
  rejected: 'red',
  uncertain: 'amber',
};

const COMM_LABEL = {
  queued: 'Queued',
  processing: 'Processing',
  accepted: 'Accepted',
  sent: 'Sent',
  delivered: 'Delivered',
  read: 'Read',
  failed: 'Failed',
  bounced: 'Bounced',
  rejected: 'Rejected',
  uncertain: 'Uncertain',
};

export function DeliveryStatusBadge({ status }) {
  const key = String(status || 'queued').toLowerCase();
  return <StatusBadge tone={COMM_TONE[key] || 'slate'}>{COMM_LABEL[key] || key}</StatusBadge>;
}
