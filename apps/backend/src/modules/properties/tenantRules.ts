// ================= TENANT TYPES =================

export const TENANT_TYPES = [
    "BACHELORS",
    "FAMILY",
    "GIRLS",
    "BOYS",
    "ANY",
  ] as const;
  
  export type TenantType = typeof TENANT_TYPES[number];
  
  // ================= TENANT RESTRICTIONS =================
  // No religion, caste, or community codes — product rule (never filter or
  // structure housing preferences by these). Keep this list in sync with
  // VALID_TENANT_RESTRICTIONS in ai-parser.service.ts and TENANT_RESTRICTION_OPTIONS
  // in PropertyDetails.tsx.
  export const TENANT_RESTRICTIONS = [
      { code: "ONLY_VEGETARIAN", label: "Only Vegetarian" },
      { code: "NO_PETS", label: "No Pets" },
      { code: "WORKING_PROFESSIONALS", label: "Working Professionals" },
      { code: "ONLY_MARRIED", label: "Only Married" },
    ];
  
  export const ALLOWED_RESTRICTION_CODES = new Set(
    TENANT_RESTRICTIONS.map(r => r.code)
  );
  