import React from 'react';
import { Clock } from 'lucide-react';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/feedback/EmptyState';

export function Phase2PlaceholderPage({ title, description }) {
  return (
    <div>
      <PageHeader title={title} description={description} />
      <SectionCard>
        <EmptyState
          icon={Clock}
          title={`${title} — Scheduled for Phase 2`}
          description="This module will be activated after Phase 1 core workflows are in production. No placeholder or demo records are shown."
        />
      </SectionCard>
    </div>
  );
}
