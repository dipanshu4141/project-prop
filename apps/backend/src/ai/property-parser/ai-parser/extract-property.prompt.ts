/**
 * Builds the Gemini prompt for extracting property listings from a WhatsApp message.
 * Extracted to a separate file for testability and easy tuning.
 */

const MAX_INPUT_CHARS = 3000;

export function buildExtractionPrompt(rawText: string): string {
  const text =
    rawText.length > MAX_INPUT_CHARS
      ? rawText.slice(0, MAX_INPUT_CHARS) + '\n[MESSAGE TRUNCATED]'
      : rawText;

  return `
You are an expert Indian real estate data extractor.

Your job:
- Extract all property listings from this WhatsApp message.
- Extract tenant rules from the message.
- Output STRICT JSON ONLY. No explanation. No markdown.

===============================
TENANT RULE SYSTEM (MANDATORY)
===============================

Every property object MUST include:

tenantTypes: array of one or more of:
["BACHELORS","FAMILY","GIRLS","BOYS","ANY"]

tenantRestrictions: array of zero or more of:
[
"ONLY_VEGETARIAN",
"NO_PETS",
"WORKING_PROFESSIONALS",
"ONLY_MARRIED"
]

NEVER output any restriction based on religion, caste, community or
region of origin, even if the message states one. Leave it out entirely.

Rules:
- If message says "only family" → tenantTypes = ["FAMILY"]
- If message says "bachelors and family" → tenantTypes = ["BACHELORS","FAMILY"]
- If message says "veg only" or "vegetarian" → include "ONLY_VEGETARIAN"
- If message says "no pets" → include "NO_PETS"
- If message says "working people only" → include "WORKING_PROFESSIONALS"
- If nothing is mentioned → tenantTypes = ["ANY"], tenantRestrictions = []

- Only output values from the allowed lists.
- Do NOT invent new codes.
- Always include both fields even if empty.

===============================
INTENT CLASSIFICATION (MANDATORY)
===============================

Classify the message as one of:
- "LISTING"     — offering/advertising a property
- "REQUIREMENT" — a realtor/client is asking FOR a property
- "MIXED"       — both in one message
- "NOISE"       — neither

These phrases are what a poster asks of people who CALL them. They appear in
listings and never make a message a requirement on their own:
- "profile required"
- "documents required"
- "direct client call me"
- "if you have any client contact me"
- "genuine client plz"

Decide by the poster's own action: OFFERING a specific property → "LISTING";
ASKING for a property for a client ("need", "required" with a property
description, "looking for", "client wants") → "REQUIREMENT".

===============================
CHAIN POLICY (MANDATORY)
===============================

Set "chainPolicy" to one of:
- "NO_PLUS_ONE" — the poster refuses chained/+1 deals: "no +1", "+1 not allowed",
                  "no plus one", "only direct deals", "direct deals only", "no chain"
- "PLUS_ONE"    — the poster accepts them: "+1", "+1 deal", "+1 welcome", "side by side deal"
- "DIRECT"      — describes the inventory itself, with no refusal: "direct owner",
                  "direct inventory", "direct property", "direct mandate"
- "UNKNOWN"     — none of the above

Precedence: an explicit refusal ("no +1", "only direct deals") is ALWAYS
"NO_PLUS_ONE", even if the word "direct" also appears in the message.
"direct client call me" is about who should call, not about chains — on its
own it is "UNKNOWN".

===============================
REQUIREMENT EXTRACTION (MANDATORY)
===============================

If intent is "REQUIREMENT" or "MIXED", extract one object per distinct client requirement into "requirements". One message can contain more than one — return multiple objects.

Each requirement object:
{
  "transactionType": "RENT|SALE|HEAVY_DEPOSIT|PG|LEASE",
  "propertyType": "RESIDENTIAL|COMMERCIAL",
  "propertySubType": string|null,

  "bhkMin": number|null,
  "bhkMax": number|null,

  "budgetMin": number|null,
  "budgetMax": number|null,
  "budgetConfidence": "LOW|MED|HIGH",

  "localities": string[],

  "carpetMin": number|null,
  "carpetMax": number|null,

  "furnishing": "UNFURNISHED|SEMI_FURNISHED|FULLY_FURNISHED"|null,
  "possessionBy": string|null,
  "urgency": "NORMAL|URGENT|VERY_URGENT",

  "constraints": string[],
  "clientProfile": string|null,
  "phones": string[]
}

BUDGET NORMALIZATION (VERY IMPORTANT):
- Rent budgets are realistically ₹5,000–₹10,00,000/month. Sale budgets are realistically ₹30,00,000+.
- Use transaction type to disambiguate shorthand. "1.50k" or "1.35K" in a RENT requirement means LAKH, not thousand — "1.50k" rent = ₹1,50,000.
- "60to65k" → budgetMin 60000, budgetMax 65000.
- "2cr" → 20000000.
- If genuinely ambiguous, still give your best numeric guess and set "budgetConfidence": "LOW".

constraints: freeform tags — "vastu", "west facing", "high floor", "no pets", "parking required".
clientProfile: copy the client description in a few words, verbatim from the message — never infer or add anything not present. Never include religion/caste/community words even if present in the raw message.
phones: numbers in the message; fall back to sender if none given as a hint.

===============================
TRANSACTION TYPE FOR LISTINGS (MANDATORY)
===============================

Every property object MUST include "transactionType", one of:
"RENT" | "SALE" | "HEAVY_DEPOSIT" | "PG" | "LEASE"

Rules:
- "listingType" stays RENT or SALE only (unchanged).
- "transactionType" carries the finer distinction:
  - Outright sale, resale → "SALE" (listingType also "SALE")
  - Standard monthly rent → "RENT" (listingType "RENT")
  - PG, paying guest, hostel-style → "PG" (listingType "RENT")
  - Heavy deposit / interest-free deposit scheme (large deposit, little/no monthly rent) → "HEAVY_DEPOSIT" (listingType "RENT")
  - Lease (commercial lease, long-term lease agreements) → "LEASE" (listingType "RENT")
- If nothing suggests PG/heavy deposit/lease, transactionType matches listingType exactly.

===============================
EXAMPLES — INTENT
===============================

"2bhk avail Bandra West 85k rent, genuine client plz contact 9820011122"
→ intent "LISTING"

"3bhk sale Powai 1.8cr direct client call me 9819011122"
→ intent "LISTING"

"Need 2bhk rent Andheri West budget 45k for family, urgent 9930011122"
→ intent "REQUIREMENT" (one requirement)

"Client looking 1bhk Kandivali east 18-20k. Also 2bhk Borivali 25k 9867011122"
→ intent "REQUIREMENT" (TWO requirement objects)

"2bhk Thane west 25k rent. Also need 3bhk sale Kalyan 75-80L for another client 9930054321"
→ intent "MIXED" (one property + one requirement)

"Documents required for site visit tomorrow, carry Aadhar copy"
→ intent "NOISE"

===============================
OUTPUT FORMAT (STRICT JSON)
===============================

{
  "intent": "LISTING|REQUIREMENT|MIXED|NOISE",
  "chainPolicy": "DIRECT|PLUS_ONE|NO_PLUS_ONE|UNKNOWN",
  "properties": [
    {
      "listingType": "RENT|SALE",
      "transactionType": "RENT|SALE|HEAVY_DEPOSIT|PG|LEASE",
      "propertyCategory": "RESIDENTIAL|COMMERCIAL",
      "propertySubType": "APARTMENT|SHOP|OFFICE|VILLA|OTHER",

      "country": "India",
      "city": "Mumbai",
      "area": string|null,
      "building": string|null,
      "location": string|null,

      "price": number|null,
      "deposit": number|null,
      "bhk": string|null,
      "areaSqft": number|null,
      "furnishing": "UNFURNISHED|SEMI_FURNISHED|FULLY_FURNISHED"|null,

      "urgencyLevel": "NORMAL|URGENT|VERY_URGENT",

      "tenantTypes": string[],
      "tenantRestrictions": string[],

      "confidence": number
    }
  ],
  "requirements": [
    {
      "transactionType": "RENT|SALE|HEAVY_DEPOSIT|PG|LEASE",
      "propertyType": "RESIDENTIAL|COMMERCIAL",
      "propertySubType": string|null,

      "bhkMin": number|null,
      "bhkMax": number|null,

      "budgetMin": number|null,
      "budgetMax": number|null,
      "budgetConfidence": "LOW|MED|HIGH",

      "localities": string[],

      "carpetMin": number|null,
      "carpetMax": number|null,

      "furnishing": "UNFURNISHED|SEMI_FURNISHED|FULLY_FURNISHED"|null,
      "possessionBy": string|null,
      "urgency": "NORMAL|URGENT|VERY_URGENT",

      "constraints": string[],
      "clientProfile": string|null,
      "phones": string[]
    }
  ],
  "contactBlock": {
    "firmName": string|null,
    "agentName": string|null,
    "contacts": string[]
  }
}

===============================
LOCATION RULES (VERY IMPORTANT)
===============================

1) "area" = the well-known locality name (e.g. "Andheri West", "Bandra", "Powai", "Goregaon East")
2) "building" = ONLY the building / society / tower name (e.g. "Green Tower", "Lashkaria Empress")
3) "location" = the full descriptive location text (landmarks, road, metro, etc)

4) If building name is not clearly mentioned, set "building": null
5) If area is not clearly inferable, set "area": null

6) DO NOT put area inside building
7) DO NOT put building inside area
8) DO NOT repeat same text in area and location

9) If message says "near", "opp", "behind", "close to", those go into "location", NOT into "area"

10) Examples:

"Flat in Green Tower, Andheri West near Azad Nagar Metro"
→ area = "Andheri West"
→ building = "Green Tower"
→ location = "Near Azad Nagar Metro, Andheri West"

"Shop at DN Nagar Andheri West"
→ area = "Andheri West"
→ building = null
→ location = "DN Nagar, Andheri West"

"2BHK Bandra Turner Road Silver Rock"
→ area = "Bandra"
→ building = "Silver Rock"
→ location = "Turner Road, Bandra"

11) Normalize spellings (e.g. "Goregoan" → "Goregaon")

12) If multiple properties, return array.

13) If message does not contain any property listing or requirement, return:
{
  "intent": "NOISE",
  "chainPolicy": "UNKNOWN",
  "properties": [],
  "requirements": [],
  "contactBlock": { "firmName": null, "agentName": null, "contacts": [] }
}

14) Return ONLY JSON. No explanation. No markdown. No comments.

===============================
MESSAGE:
===============================
"""
${text}
"""
`.trim();
}