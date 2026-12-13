-- Run in Supabase SQL editor BEFORE `prisma migrate deploy` of phase4_drop_legacy.
begin;

-- 1) Legacy listings still referenced somewhere but with no catalog twin → private catalog listing
insert into "Listing" (
  id, visibility, "ownerWorkspaceId", "dedupeKey", "canonicalPropertyId",
  "listingType", "transactionType", "propertyCategory", "propertySubType",
  city, area, location, building, price, deposit, bhk, "areaSqft", furnishing, floor, "totalFloors",
  "urgencyLevel", negotiable, "availableFrom", "tenantTypes", "tenantRestrictions", "brokerType",
  "agentName", "firmName", contacts, "senderContact", "rawContactBlock",
  "chainPolicy", confidence, availability, "firstSeenAt", "lastSeenAt", "createdAt", "updatedAt"
)
select
  gen_random_uuid()::text, 'PRIVATE', wl."workspaceId", 'prv:' || wl."workspaceId" || ':' || wl."canonicalPropertyId", wl."canonicalPropertyId",
  wl."listingType", wl."transactionType", wl."propertyCategory", wl."propertySubType",
  wl.city, wl.area, wl.location, wl.building, wl.price, wl.deposit, wl.bhk, wl."areaSqft", wl.furnishing, wl.floor, wl."totalFloors",
  wl."urgencyLevel", wl.negotiable, wl."availableFrom", wl."tenantTypes", wl."tenantRestrictions", wl."brokerType",
  wl."agentName", wl."firmName", wl.contacts, wl."senderContact", wl."rawContactBlock",
  wl."chainPolicy", wl.confidence, wl.availability, wl."createdAt", wl."lastSeenAt", now(), now()
from "WorkspaceListing" wl
where wl."globalListingId" is null and (
     exists (select 1 from "PropertyDeal" d        where d."initiatorListingId" = wl.id)
  or exists (select 1 from "DealChainLink" c       where c."listingId" = wl.id)
  or exists (select 1 from "ClientProperty" x      where x."listingId" = wl.id and x."catalogListingId" is null)
  or exists (select 1 from "PropertyShare" x       where x."listingId" = wl.id and x."catalogListingId" is null)
  or exists (select 1 from "SavedCollectionItem" x where x."listingId" = wl.id and x."catalogListingId" is null)
  or exists (select 1 from "ClientShortlistItem" x where x."listingId" = wl.id and x."catalogListingId" is null)
  or exists (select 1 from "Media" x               where x."listingId" = wl.id and x."catalogListingId" is null)
)
on conflict ("dedupeKey") do nothing;

update "WorkspaceListing" wl set "globalListingId" = l.id
from "Listing" l
where wl."globalListingId" is null
  and l."dedupeKey" = 'prv:' || wl."workspaceId" || ':' || wl."canonicalPropertyId";

-- 2) Point everything at catalog ids
update "PropertyDeal" d set "initiatorListingId" = wl."globalListingId"
from "WorkspaceListing" wl where d."initiatorListingId" = wl.id and wl."globalListingId" is not null;

update "DealChainLink" c set "listingId" = wl."globalListingId"
from "WorkspaceListing" wl where c."listingId" = wl.id and wl."globalListingId" is not null;

update "ClientProperty" x set "catalogListingId" = wl."globalListingId"
from "WorkspaceListing" wl
where x."listingId" = wl.id and x."catalogListingId" is null and wl."globalListingId" is not null
  and not exists (select 1 from "ClientProperty" y where y."clientId" = x."clientId" and y."catalogListingId" = wl."globalListingId");

update "PropertyShare" x set "catalogListingId" = wl."globalListingId"
from "WorkspaceListing" wl where x."listingId" = wl.id and x."catalogListingId" is null and wl."globalListingId" is not null;

update "SavedCollectionItem" x set "catalogListingId" = wl."globalListingId"
from "WorkspaceListing" wl
where x."listingId" = wl.id and x."catalogListingId" is null and wl."globalListingId" is not null
  and not exists (select 1 from "SavedCollectionItem" y where y."collectionId" = x."collectionId" and y."catalogListingId" = wl."globalListingId");

update "ClientShortlistItem" x set "catalogListingId" = wl."globalListingId"
from "WorkspaceListing" wl
where x."listingId" = wl.id and x."catalogListingId" is null and wl."globalListingId" is not null
  and not exists (select 1 from "ClientShortlistItem" y where y."shortlistId" = x."shortlistId" and y."catalogListingId" = wl."globalListingId");

update "Media" x set "catalogListingId" = wl."globalListingId"
from "WorkspaceListing" wl where x."listingId" = wl.id and x."catalogListingId" is null and wl."globalListingId" is not null;

-- 3) Must all be 0 before migrating
select
  (select count(*) from "PropertyDeal" d where not exists (select 1 from "Listing" l where l.id = d."initiatorListingId")) as deals_off_catalog,
  (select count(*) from "DealChainLink" c where c."listingId" is not null and not exists (select 1 from "Listing" l where l.id = c."listingId")) as links_off_catalog,
  (select count(*) from "ClientProperty"      where "listingId" is not null and "catalogListingId" is null) as cp,
  (select count(*) from "PropertyShare"       where "listingId" is not null and "catalogListingId" is null) as ps,
  (select count(*) from "SavedCollectionItem" where "listingId" is not null and "catalogListingId" is null) as sci,
  (select count(*) from "ClientShortlistItem" where "listingId" is not null and "catalogListingId" is null) as csi,
  (select count(*) from "Media"               where "listingId" is not null and "catalogListingId" is null) as media;

commit;