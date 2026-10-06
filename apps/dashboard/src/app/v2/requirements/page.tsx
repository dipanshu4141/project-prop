import { Suspense } from 'react';
import RequirementsPageClient from './RequirementsPageClient';

export default function RequirementsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading requirements…</div>}>
      <RequirementsPageClient />
    </Suspense>
  );
}