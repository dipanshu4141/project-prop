# Diff Details

Date : 2026-09-19 21:17:38

Directory /Users/zerone/Documents/Coding/projectProp/apps

Total : 36 files,  2143 codes, 134 comments, 326 blanks, all 2603 lines

[Summary](results.md) / [Details](details.md) / [Diff Summary](diff.md) / Diff Details

## Files
| filename | language | code | comment | blank | total |
| :--- | :--- | ---: | ---: | ---: | ---: |
| [apps/backend/package.json](/apps/backend/package.json) | JSON | 1 | 0 | 0 | 1 |
| [apps/backend/prisma/migrations/20260903020243\_add\_workspace\_listing\_message\_index/migration.sql](/apps/backend/prisma/migrations/20260903020243_add_workspace_listing_message_index/migration.sql) | MS SQL | 1 | 1 | 1 | 3 |
| [apps/backend/prisma/migrations/20260918134114\_add\_requirements\_phase1/migration.sql](/apps/backend/prisma/migrations/20260918134114_add_requirements_phase1/migration.sql) | MS SQL | 44 | 13 | 14 | 71 |
| [apps/backend/prisma/migrations/20260918154503\_add\_workspace\_listing\_transaction\_type/migration.sql](/apps/backend/prisma/migrations/20260918154503_add_workspace_listing_transaction_type/migration.sql) | MS SQL | 1 | 1 | 1 | 3 |
| [apps/backend/prisma/migrations/20260918164447\_add\_match\_candidates/migration.sql](/apps/backend/prisma/migrations/20260918164447_add_match_candidates/migration.sql) | MS SQL | 37 | 15 | 17 | 69 |
| [apps/backend/prisma/migrations/20260919154358\_add\_global\_availability\_signal/migration.sql](/apps/backend/prisma/migrations/20260919154358_add_global_availability_signal/migration.sql) | MS SQL | 2 | 1 | 1 | 4 |
| [apps/backend/src/ai/property-parser/ai-parser/ai-parser.service.ts](/apps/backend/src/ai/property-parser/ai-parser/ai-parser.service.ts) | TypeScript | 80 | 0 | 15 | 95 |
| [apps/backend/src/ai/property-parser/ai-parser/ai-parser.types.ts](/apps/backend/src/ai/property-parser/ai-parser/ai-parser.types.ts) | TypeScript | 26 | 0 | 8 | 34 |
| [apps/backend/src/ai/property-parser/ai-parser/extract-property.prompt.ts](/apps/backend/src/ai/property-parser/ai-parser/extract-property.prompt.ts) | TypeScript | 121 | 0 | 0 | 121 |
| [apps/backend/src/app.module.ts](/apps/backend/src/app.module.ts) | TypeScript | 4 | 0 | 0 | 4 |
| [apps/backend/src/modules/ingestion/ingestion.module.ts](/apps/backend/src/modules/ingestion/ingestion.module.ts) | TypeScript | 1 | 0 | 0 | 1 |
| [apps/backend/src/modules/ingestion/ingestion.service.ts](/apps/backend/src/modules/ingestion/ingestion.service.ts) | TypeScript | -14 | -5 | -2 | -21 |
| [apps/backend/src/modules/messages/pre-classifier.service.ts](/apps/backend/src/modules/messages/pre-classifier.service.ts) | TypeScript | 13 | 0 | 3 | 16 |
| [apps/backend/src/modules/private-groups/private-groups.service.ts](/apps/backend/src/modules/private-groups/private-groups.service.ts) | TypeScript | 4 | 0 | 0 | 4 |
| [apps/backend/src/modules/properties/properties.module.ts](/apps/backend/src/modules/properties/properties.module.ts) | TypeScript | 1 | 0 | 0 | 1 |
| [apps/backend/src/modules/properties/properties.service.ts](/apps/backend/src/modules/properties/properties.service.ts) | TypeScript | 27 | 9 | 5 | 41 |
| [apps/backend/src/modules/requirements/match-scorer.service.ts](/apps/backend/src/modules/requirements/match-scorer.service.ts) | TypeScript | 174 | 25 | 35 | 234 |
| [apps/backend/src/modules/requirements/requirement-lifecycle.service.ts](/apps/backend/src/modules/requirements/requirement-lifecycle.service.ts) | TypeScript | 29 | 0 | 8 | 37 |
| [apps/backend/src/modules/requirements/requirements.controller.ts](/apps/backend/src/modules/requirements/requirements.controller.ts) | TypeScript | 56 | 0 | 7 | 63 |
| [apps/backend/src/modules/requirements/requirements.module.ts](/apps/backend/src/modules/requirements/requirements.module.ts) | TypeScript | 13 | 0 | 1 | 14 |
| [apps/backend/src/modules/requirements/requirements.service.ts](/apps/backend/src/modules/requirements/requirements.service.ts) | TypeScript | 310 | 56 | 59 | 425 |
| [apps/dashboard/src/app/api/requirements/\[id\]/candidates/\[candidateId\]/attempt/route.ts](/apps/dashboard/src/app/api/requirements/%5Bid%5D/candidates/%5BcandidateId%5D/attempt/route.ts) | TypeScript | 8 | 0 | 1 | 9 |
| [apps/dashboard/src/app/api/requirements/\[id\]/candidates/\[candidateId\]/status/route.ts](/apps/dashboard/src/app/api/requirements/%5Bid%5D/candidates/%5BcandidateId%5D/status/route.ts) | TypeScript | 8 | 0 | 1 | 9 |
| [apps/dashboard/src/app/api/requirements/\[id\]/route.ts](/apps/dashboard/src/app/api/requirements/%5Bid%5D/route.ts) | TypeScript | 6 | 0 | 1 | 7 |
| [apps/dashboard/src/app/api/requirements/for-listing/\[listingId\]/route.ts](/apps/dashboard/src/app/api/requirements/for-listing/%5BlistingId%5D/route.ts) | TypeScript | 6 | 0 | 1 | 7 |
| [apps/dashboard/src/app/api/requirements/route.ts](/apps/dashboard/src/app/api/requirements/route.ts) | TypeScript | 4 | 0 | 1 | 5 |
| [apps/dashboard/src/app/v2/groups/page.tsx](/apps/dashboard/src/app/v2/groups/page.tsx) | TypeScript JSX | 1 | 0 | 0 | 1 |
| [apps/dashboard/src/app/v2/properties/\[id\]/page.tsx](/apps/dashboard/src/app/v2/properties/%5Bid%5D/page.tsx) | TypeScript JSX | 2 | 0 | 1 | 3 |
| [apps/dashboard/src/app/v2/requirements/RequirementFilters.tsx](/apps/dashboard/src/app/v2/requirements/RequirementFilters.tsx) | TypeScript JSX | 245 | 0 | 35 | 280 |
| [apps/dashboard/src/app/v2/requirements/RequirementsClient.tsx](/apps/dashboard/src/app/v2/requirements/RequirementsClient.tsx) | TypeScript JSX | 184 | 4 | 21 | 209 |
| [apps/dashboard/src/app/v2/requirements/RequirementsPageClient.tsx](/apps/dashboard/src/app/v2/requirements/RequirementsPageClient.tsx) | TypeScript JSX | 12 | 0 | 2 | 14 |
| [apps/dashboard/src/app/v2/requirements/\[id\]/RequirementDetailClient.tsx](/apps/dashboard/src/app/v2/requirements/%5Bid%5D/RequirementDetailClient.tsx) | TypeScript JSX | 362 | 14 | 43 | 419 |
| [apps/dashboard/src/app/v2/requirements/\[id\]/page.tsx](/apps/dashboard/src/app/v2/requirements/%5Bid%5D/page.tsx) | TypeScript JSX | 69 | 0 | 7 | 76 |
| [apps/dashboard/src/app/v2/requirements/page.tsx](/apps/dashboard/src/app/v2/requirements/page.tsx) | TypeScript JSX | 9 | 0 | 1 | 10 |
| [apps/dashboard/src/components/v2/cards/RequirementCard.tsx](/apps/dashboard/src/components/v2/cards/RequirementCard.tsx) | TypeScript JSX | 159 | 0 | 20 | 179 |
| [apps/dashboard/src/components/v2/property/MatchingRequirements.tsx](/apps/dashboard/src/components/v2/property/MatchingRequirements.tsx) | TypeScript JSX | 137 | 0 | 18 | 155 |

[Summary](results.md) / [Details](details.md) / [Diff Summary](diff.md) / Diff Details