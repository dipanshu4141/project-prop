'use client';

import { Suspense } from 'react';
import { PageContainer } from '@/components/v2/layout/PageContainer';
import { PageHeader } from '@/components/v2/layout/PageHeader';
import RequirementsClient from './RequirementsClient';

function RequirementsSkeleton() {
  return (
    <div className="mt-4 space-y-3 sm:mt-5">
      <div className="h-[104px] rounded-2xl border border-slate-200 bg-white animate-pulse" />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-40 rounded-2xl border border-slate-100 bg-white animate-pulse" />
        ))}
      </div>
    </div>
  );
}

export default function RequirementsPageClient() {
  return (
    <PageContainer className="bg-[#F7F5F0]">
      <PageHeader title="Requirements" />
      <Suspense fallback={<RequirementsSkeleton />}>
        <RequirementsClient />
      </Suspense>
    </PageContainer>
  );
}