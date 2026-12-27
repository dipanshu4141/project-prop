import { serverGet } from "@/lib/serverApi";
import { notFound } from "next/navigation";
import RequirementDetailClient from "./RequirementDetailClient";

export type CandidateListing = {
  id: string;
  refCode?: string;
  bhk: string | null;
  propertySubType: string | null;
  area: string | null;
  location?: string | null;
  price: string | null;
  listingType: string | null;
  areaSqft?: number | null;
  furnishing?: string | null;
  contacts?: string[];
  senderContact?: string | null;
  message?: { groupName: string | null; rawText: string | null } | null;
  listingAgents?: { agent: { name: string | null; phones: { phone: string }[] } }[];
  isMine?: boolean;
};

export type Candidate = {
  id: string;
  score: number;
  explain: { label: string; symbol: string; reason: string }[];
  status: string;
  attemptCount: number;
  lastContactedAt: string | null;
  nextActionAt: string | null;
  notes: string | null;
  listing: CandidateListing;
  locked?: boolean;
  expectedChain?: 'TWO_WAY' | 'THREE_WAY';
  chainWarning?: boolean;
};

export type RequirementDetail = {
  id: string;
  transactionType: string;
  propertyType: string;
  propertySubType: string | null;
  bhkMin: number | null;
  bhkMax: number | null;
  budgetMin: string | null;
  budgetMax: string | null;
  budgetConfidence: string;
  localities: string[];
  furnishing: string | null;
  urgency: string;
  constraints: string[];
  clientProfile: string | null;
  chainPolicy: string;
  status: string;
  postCount: number;
  lastSeenAt: string;
  phones: string[];
  isPrivate?: boolean;
  message: { rawText: string; groupName: string | null } | null;
};

export type RequirementDetailData = {
  requirement: RequirementDetail;
  recommended: Candidate[];
  weaker: Candidate[];
  followUps: Record<string, Candidate[]>;
};

async function getRequirement(id: string): Promise<RequirementDetailData | null> {
  try { return await serverGet<RequirementDetailData>(`/catalog/requirements/${id}`); }
  catch { return null; }
}

export default async function RequirementDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const data = await getRequirement(id);
  if (!data) notFound();

  return <RequirementDetailClient id={id} initialData={data} />;
}