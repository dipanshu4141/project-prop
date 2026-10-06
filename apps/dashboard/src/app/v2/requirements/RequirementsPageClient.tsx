'use client';

import { PageContainer } from '@/components/v2/layout/PageContainer';
import { PageHeader } from '@/components/v2/layout/PageHeader';
import RequirementsClient from './RequirementsClient';

export default function RequirementsPageClient() {
  return (
    <PageContainer className="bg-[#F7F5F0]">
      <PageHeader title="Requirements" />
      <RequirementsClient />
    </PageContainer>
  );
}