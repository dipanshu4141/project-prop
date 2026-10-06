import { Suspense } from "react";
import PropertiesPageClient from "./PropertiesPageClient";
import PropertiesLoading from "./loading";

export default function PropertiesPage() {
  return (
    <Suspense fallback={<PropertiesLoading />}>
      <PropertiesPageClient />
    </Suspense>
  );
}