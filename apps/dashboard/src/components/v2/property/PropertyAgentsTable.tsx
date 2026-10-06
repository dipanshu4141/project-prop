"use client";

import { useState } from "react";
import { Phone, Trash2, Pencil, UserCircle2, MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { apiDel } from "@/lib/api";
import { EditAgentModal } from "@/components/v2/agents/EditAgentModal";

type AgentPhone = { phone: string };

type Agent = {
  id:        string;
  name?:     string | null;
  firmName?: string | null;
  phones?:   AgentPhone[] | string[] | null;
};

type Props = {
  propertyId: string;
  firmName:   string | null;
  agents:     Agent[] | null | undefined;
  confidence: number;
  editable?:  boolean;
  property?:  any;
};

function getPhoneStrings(agent: Agent): string[] {
  if (!Array.isArray(agent.phones) || agent.phones.length === 0) return [];
  return agent.phones.map((p) => (typeof p === "string" ? p : (p as AgentPhone).phone));
}

function initials(name?: string | null) {
  if (!name) return "?";
  return name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
}

function toDialable(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 10 ? `91${digits}` : digits;
}

function buildWhatsAppPrefill(property: any): string {
  if (!property) return "Hi, is this property still available?";
  const title = [property.bhk, property.propertySubType].filter(Boolean).join(" ") || "your property";
  const location = property.area || property.city || property.location || "";
  return `Hi, I'm interested in the ${title}${location ? ` in ${location}` : ""}${property.refCode ? ` (${property.refCode})` : ""}. Is it still available?`;
}

export function PropertyAgentsTable({ propertyId, agents, confidence, editable = false, property }: Props) {
  const router = useRouter();
  const safeAgents: Agent[] = Array.isArray(agents) ? agents : [];
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null);

  async function removeAgent(agentId: string) {
    if (!confirm("Remove this realtor from the property?")) return;
    try {
      await apiDel(`/properties/${propertyId}/agents/${agentId}`);
      router.refresh();
    } catch {
      alert("Failed to remove realtor.");
    }
  }

  if (safeAgents.length === 0) {
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
        <UserCircle2 className="h-8 w-8 flex-shrink-0 text-slate-300" strokeWidth={1.5} />
        <p className="text-[13px] text-slate-500">No realtor linked to this listing yet.</p>
      </div>
    );
  }

  const waMessage = buildWhatsAppPrefill(property);

  return (
    <>
      <div className="space-y-2">
        {safeAgents.map((agent) => {
          const phones = getPhoneStrings(agent);
          return (
            <div key={agent.id} className="rounded-2xl bg-slate-50 p-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-sky-100 text-[12px] font-bold text-sky-700">
                  {initials(agent.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold text-[#0B1F14]">{agent.name ?? "Unnamed realtor"}</p>
                  {agent.firmName && <p className="truncate text-[12px] text-slate-500">{agent.firmName}</p>}
                </div>
                {editable && (
                  <div className="flex flex-shrink-0 items-center gap-1">
                    <button onClick={() => setEditingAgent(agent)} aria-label="Edit realtor"
                      className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-white">
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button onClick={() => removeAgent(agent.id)} aria-label="Remove realtor"
                      className="flex h-9 w-9 items-center justify-center rounded-full text-slate-400 hover:bg-white hover:text-red-600">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              {phones.length > 0 && (
                <div className="mt-2.5 space-y-1.5">
                  {phones.map((phone) => (
                    <div key={phone} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2">
                      <span className="flex-1 text-[13px] font-medium tabular-nums text-slate-700">{phone}</span>
                      <a href={`tel:+${toDialable(phone)}`} aria-label={`Call ${phone}`}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-[#0B1F14] ring-1 ring-inset ring-slate-200">
                        <Phone className="h-3.5 w-3.5" />
                      </a>
                      <a href={`https://wa.me/${toDialable(phone)}?text=${encodeURIComponent(waMessage)}`}
                        target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${phone}`}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-[#25D366] text-white">
                        <MessageCircle className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}

        {Number.isFinite(confidence) && confidence > 0 && (
          <div className="flex items-center justify-between px-1 pt-1">
            <p className="text-[12px] text-slate-500">Parse confidence</p>
            <div className="flex items-center gap-2">
              <div className="h-1.5 w-24 rounded-full bg-slate-100">
                <div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${Math.min(confidence * 100, 100)}%` }} />
              </div>
              <span className="text-[12px] font-medium tabular-nums text-slate-600">{(confidence * 100).toFixed(0)}%</span>
            </div>
          </div>
        )}
      </div>

      {editingAgent && (
        <EditAgentModal
          agent={{ id: editingAgent.id, name: editingAgent.name, firmName: editingAgent.firmName, phones: getPhoneStrings(editingAgent) }}
          onClose={() => setEditingAgent(null)}
          onSaved={() => { setEditingAgent(null); router.refresh(); }}
        />
      )}
    </>
  );
}