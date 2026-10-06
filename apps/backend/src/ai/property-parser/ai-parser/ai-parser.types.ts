/* ============================================================
   ai-parser.types.ts
   All shared types for the AI property parsing system.
   ============================================================ */

// ── Raw AI output shapes ──────────────────────────────────────

export interface AiProperty {
  listingType: 'RENT' | 'SALE';
  transactionType: 'RENT' | 'SALE' | 'HEAVY_DEPOSIT' | 'PG' | 'LEASE';
  propertyCategory: 'RESIDENTIAL' | 'COMMERCIAL';
  propertySubType: string;

  country: string | null;
  city: string | null;
  area: string | null;
  location: string | null;
  building: string | null;

  price: number | null;
  deposit: number | null;
  bhk: string | null;
  areaSqft: number | null;
  furnishing: 'UNFURNISHED' | 'SEMI_FURNISHED' | 'FULLY_FURNISHED' | null;

  urgencyLevel: 'NORMAL' | 'URGENT' | 'VERY_URGENT';
  tenantTypes: string[];
  tenantRestrictions: string[];

  /** Clamped to [0, 1] after parsing */
  confidence: number;
}

export interface AiContactBlock {
  firmName: string | null;
  agentName: string | null;
  /** Phone numbers, normalised to E.164 where possible */
  contacts: string[];
}

export type RequirementIntent = 'LISTING' | 'REQUIREMENT' | 'MIXED' | 'NOISE';
export type ChainPolicyValue = 'DIRECT' | 'PLUS_ONE' | 'NO_PLUS_ONE' | 'UNKNOWN';
export type BudgetConfidence = 'LOW' | 'MED' | 'HIGH';

export interface AiRequirement {
transactionType: 'RENT' | 'SALE' | 'HEAVY_DEPOSIT' | 'PG' | 'LEASE';
propertyType: 'RESIDENTIAL' | 'COMMERCIAL';
propertySubType: string | null;

bhkMin: number | null;
bhkMax: number | null;

budgetMin: number | null;
budgetMax: number | null;
budgetConfidence: BudgetConfidence;

localities: string[];

carpetMin: number | null;
carpetMax: number | null;

furnishing: 'UNFURNISHED' | 'SEMI_FURNISHED' | 'FULLY_FURNISHED' | null;
possessionBy: string | null;
urgency: 'NORMAL' | 'URGENT' | 'VERY_URGENT';

constraints: string[];
clientProfile: string | null;
phones: string[];
}

export interface AiParseResult {
intent: RequirementIntent;
chainPolicy: ChainPolicyValue;
properties: AiProperty[];
requirements: AiRequirement[];
contactBlock: AiContactBlock;
}

// ── Service outcome ───────────────────────────────────────────

export type ParseOutcome =
  | { success: true; data: AiParseResult; truncated: boolean }
  | { success: false; reason: ParseFailureReason };

export type ParseFailureReason =
  | 'empty_input'
  | 'gemini_error'
  | 'parse_error'
  | 'shape_error'
  | 'timeout';