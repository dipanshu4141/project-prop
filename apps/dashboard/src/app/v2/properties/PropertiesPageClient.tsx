"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { PageContainer } from "@/components/v2/layout/PageContainer";
import PropertiesClient from "./PropertiesClient";
import AddPropertyModal from "./AddPropertyModal";
import { PasteMessageButton } from "@/components/v2/property/PasteMessageButton";

export default function PropertiesPageClient() {
  const [addOpen, setAddOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);

  return (
    <PageContainer>
      {/* Header: secondary action only */}
      {/* <div className="flex items-center justify-end gap-2 pb-5">
        <PasteMessageButton />
      </div> */}

      <PropertiesClient onSelectingChange={setSelecting} />

      {/* Floating add button. Rises when selection is on (mobile only; desktop stays at bottom-6). */}
      <button
        onClick={() => setAddOpen(true)}
        aria-label="Add property"
        title="Add property"
        className={[
          "fixed right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-700 text-white shadow-lg shadow-emerald-900/20 transition-all duration-300 ease-out hover:scale-105 hover:bg-emerald-800 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 lg:bottom-6 lg:right-8",
          selecting
            ? "bottom-[calc(10rem+env(safe-area-inset-bottom))]"
            : "bottom-[calc(5rem+env(safe-area-inset-bottom))]",
        ].join(" ")}
      >
        <Plus className="h-6 w-6" strokeWidth={2.25} />
      </button>

      <AddPropertyModal open={addOpen} onClose={() => setAddOpen(false)} />
    </PageContainer>
  );
}