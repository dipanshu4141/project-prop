"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { PageContainer } from "@/components/v2/layout/PageContainer";
import PropertiesClient from "./PropertiesClient";
import AddPropertyModal from "./AddPropertyModal";
import { PasteMessageButton } from "@/components/v2/property/PasteMessageButton";

export default function PropertiesPageClient() {
  const [addOpen, setAddOpen] = useState(false);

  return (
    <PageContainer>
      <div className="flex justify-end gap-2 pb-4">
        <PasteMessageButton />
        <button
          onClick={() => setAddOpen(true)}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-[#0B1F14] pl-3 pr-4 text-[14px] font-semibold text-white shadow-sm transition-colors hover:bg-[#1A3525]"
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500">
            <Plus className="h-3.5 w-3.5" />
          </span>
          Add property
        </button>
      </div>

      <PropertiesClient />

      <AddPropertyModal open={addOpen} onClose={() => setAddOpen(false)} />
    </PageContainer>
  );
}