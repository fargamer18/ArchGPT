import { getProfessionalCategorySearchTerms, type ProfessionalCategory, type ProfessionalReferencePoint } from "./professionals";

const JUSTDIAL_RAPIDAPI_HOST =
  process.env.JUSTDIAL_RAPIDAPI_HOST || "justdial-jd-unofficial.p.rapidapi.com";
const JUSTDIAL_RAPIDAPI_BASE_URL =
  process.env.JUSTDIAL_RAPIDAPI_BASE_URL || `https://${JUSTDIAL_RAPIDAPI_HOST}`;
const JUSTDIAL_USER_AGENT =
  process.env.JUSTDIAL_USER_AGENT || "ArchGPT/1.0 (local development)";

export type JustdialBusinessRecord = {
  docId: string | null;
  businessUrl: string | null;
  name: string;
  rating: number | null;
  reviewCount: number | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  latitude: number | null;
  longitude: number | null;
};

type JustdialPublicCategoryDefinition = {
  categorySlug: string;
  ncatid: string;
};

const JUSTDIAL_PUBLIC_CATEGORY_PAGES: Partial<Record<ProfessionalCategory, JustdialPublicCategoryDefinition[]>> = {
  lawyer: [
    { categorySlug: "Lawyers", ncatid: "10296083" },
    { categorySlug: "Legal-Consultants", ncatid: "10298477" },
    { categorySlug: "Law-Firms", ncatid: "10295991" },
  ],
  architect: [{ categorySlug: "Architects", ncatid: "10020039" }],
};

const JUSTDIAL_CITY_ALIASES: Record<string, string[]> = {
  bangalore: ["Bengaluru"],
  bengaluru: ["Bangalore"],
};

const APIFY_GOOGLE_MAPS_ACTOR_ID = process.env.APIFY_GOOGLE_MAPS_ACTOR_ID || "happitap~lead-extractor-google-map";
const APIFY_API_TOKEN = process.env.APIFY_API_TOKEN || process.env.APIFY_TOKEN || "";

type NominatimSearchResult = {
  display_name?: string;
  lat?: string;
  lon?: string;
  address?: Record<string, string>;
};

type OpenStreetMapOverpassElement = {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: {
    lat?: number;
    lon?: number;
  };
  tags?: Record<string, string>;
};

type OpenStreetMapOverpassResponse = {
  elements?: OpenStreetMapOverpassElement[];
};

type ApifyGoogleMapsRecord = {
  name?: string;
  url?: string;
  address?: string;
  phone?: string;
  website?: string;
  rating?: number | string | null;
  reviewCount?: number | string | null;
  category?: string;
  location?: {
    lat?: number | string | null;
    lng?: number | string | null;
  };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeKey(value: string) {
  return String(value || "").replace(/[^a-z0-9]/gi, "").toLowerCase();
}

function toText(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const entry of value) {
      const nested = toText(entry);
      if (nested) {
        return nested;
      }
    }

    return null;
  }

  if (typeof value === "string") {
    const text = value.trim();
    return text || null;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }

  return null;
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  const text = toText(value);
  if (!text) {
    return null;
  }

  const parsed = Number(text.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/)?.[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

function findValueInTree(value: unknown, candidateKeys: string[], depth = 0, candidateSet = new Set(candidateKeys.map(normalizeKey))): unknown {
  if (value == null || depth > 5) {
    return undefined;
  }

  if (Array.isArray(value)) {
    for (const entry of value) {
      const nested = findValueInTree(entry, candidateKeys, depth + 1, candidateSet);
      if (nested !== undefined) {
        return nested;
      }
    }

    return undefined;
  }

  if (!isRecord(value)) {
    return undefined;
  }

  for (const [key, child] of Object.entries(value)) {
    if (candidateSet.has(normalizeKey(key)) && child != null) {
      return child;
    }

    const nested = findValueInTree(child, candidateKeys, depth + 1, candidateSet);
    if (nested !== undefined) {
      return nested;
    }
  }

  return undefined;
}

function collectArrayCandidates(value: unknown, depth = 0): unknown[][] {
  if (value == null || depth > 5) {
    return [];
  }

  if (Array.isArray(value)) {
    return [value];
  }

  if (!isRecord(value)) {
    return [];
  }

  return Object.values(value).flatMap((child) => collectArrayCandidates(child, depth + 1));
}

function looksLikeBusinessRecord(value: unknown) {
  if (!isRecord(value)) {
    return false;
  }

  return Boolean(
    toText(findValueInTree(value, ["name", "business_name", "title", "company_name", "listing_name"])) ||
      toText(findValueInTree(value, ["business_url", "businessUrl", "profile_url", "profileUrl", "listing_url", "listingUrl"])),
  );
}

function scoreSearchArray(items: unknown[]) {
  return items.slice(0, 6).reduce<number>((score, item) => {
    if (!isRecord(item)) {
      return score;
    }

    const name = toText(findValueInTree(item, ["name", "business_name", "title", "company_name", "listing_name"]));
    const businessUrl = toText(findValueInTree(item, ["business_url", "businessUrl", "profile_url", "profileUrl", "listing_url", "listingUrl"]));
    const address = toText(findValueInTree(item, ["address", "formatted_address", "full_address", "location", "address_line"]));

    return score + (name ? 1 : 0) + (businessUrl ? 1.5 : 0) + (address ? 0.5 : 0);
  }, 0);
}

function extractSearchItems(payload: unknown) {
  if (looksLikeBusinessRecord(payload)) {
    return [payload as Record<string, unknown>];
  }

  const arrays = collectArrayCandidates(payload).filter((items) => items.some(isRecord));
  if (arrays.length === 0) {
    return [];
  }

  return [...arrays]
    .sort((left, right) => scoreSearchArray(right) - scoreSearchArray(left))[0]
    .filter(isRecord);
}

function extractErrorMessage(payload: unknown) {
  return toText(findValueInTree(payload, ["error_message", "error", "message", "description", "detail"])) || null;
}

function normalizeJustdialUrl(value: string | null | undefined) {
  const candidate = String(value || "").trim();
  if (!candidate) {
    return null;
  }

  if (/^https?:\/\//i.test(candidate)) {
    return candidate;
  }

  if (/^\/\//.test(candidate)) {
    return `https:${candidate}`;
  }

  if (/^www\./i.test(candidate)) {
    return `https://${candidate}`;
  }

  if (/^\/.+/.test(candidate)) {
    return `https://www.justdial.com${candidate}`;
  }

  if (/justdial\.com/i.test(candidate)) {
    return `https://${candidate.replace(/^https?:\/\//i, "")}`;
  }

  return null;
}

function extractLocationLabel(address: Record<string, string> | undefined, displayName: string | undefined) {
  const preferredKeys = [
    "neighbourhood",
    "suburb",
    "city_district",
    "city",
    "town",
    "village",
    "municipality",
    "county",
    "state_district",
    "state",
    "country",
  ];

  const parts = preferredKeys
    .map((key) => address?.[key]?.trim())
    .filter((value): value is string => Boolean(value));

  if (parts.length > 0) {
    return Array.from(new Set(parts)).slice(0, 3).join(", ");
  }

  const displayParts = String(displayName || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  if (displayParts.length > 0) {
    return displayParts.slice(0, 3).join(", ");
  }

  return null;
}

function extractLocationSearchLocation(address: Record<string, string> | undefined, displayName: string | undefined) {
  const preferredKeys = ["city", "town", "municipality", "village", "city_district", "county", "state_district", "state"];

  for (const key of preferredKeys) {
    const value = address?.[key]?.trim();
    if (value) {
      return value;
    }
  }

  const displayParts = String(displayName || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  if (displayParts.length >= 2) {
    return displayParts[1];
  }

  if (displayParts.length === 1) {
    return displayParts[0];
  }

  return null;
}

function buildNominatimHeaders() {
  return {
    "Accept-Language": "en",
    "User-Agent": JUSTDIAL_USER_AGENT,
  };
}

function buildJustdialHeaders() {
  return {
    "Accept-Language": "en",
    "User-Agent": JUSTDIAL_USER_AGENT,
  };
}

function slugifyJustdialSegment(value: string) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function buildJustdialPublicCategoryUrl(location: string, definition: JustdialPublicCategoryDefinition) {
  const safeLocation = slugifyJustdialSegment(location) || "Bangalore";
  const safeCategory = slugifyJustdialSegment(definition.categorySlug) || definition.categorySlug;
  return `https://www.justdial.com/${safeLocation}/${safeCategory}/nct-${definition.ncatid}`;
}

function extractNextDataJson(html: string) {
  const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/i);
  if (!match) {
    return null;
  }

  try {
    return JSON.parse(match[1]) as unknown;
  } catch {
    return null;
  }
}

function looksLikeJustdialResultTable(value: unknown) {
  if (!isRecord(value) || !Array.isArray(value.columns) || !Array.isArray(value.data)) {
    return false;
  }

  const columns = value.columns.filter((column): column is string => typeof column === "string");
  const normalizedColumns = new Set(columns.map(normalizeKey));
  return normalizedColumns.has("docid") && normalizedColumns.has("name");
}

function findJustdialResultTable(value: unknown): { columns: string[]; data: unknown[][] } | null {
  if (value == null) {
    return null;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const nested = findJustdialResultTable(item);
      if (nested) {
        return nested;
      }
    }

    return null;
  }

  if (!isRecord(value)) {
    return null;
  }

  if (looksLikeJustdialResultTable(value)) {
    const tableValue = value as { columns: unknown[]; data: unknown[] };
    return {
      columns: tableValue.columns.filter((column): column is string => typeof column === "string"),
      data: tableValue.data.filter(Array.isArray) as unknown[][],
    };
  }

  for (const child of Object.values(value)) {
    const nested = findJustdialResultTable(child);
    if (nested) {
      return nested;
    }
  }

  return null;
}

function buildRowObject(columns: string[], row: unknown[]) {
  return columns.reduce<Record<string, unknown>>((result, column, index) => {
    result[column] = row[index];
    return result;
  }, {});
}

function collectPublicLocationCandidates(reference: ProfessionalReferencePoint) {
  const candidates = new Set<string>();
  const rawValues = [reference.searchLocation, reference.label];

  rawValues.forEach((value) => {
    const text = String(value || "").trim();
    if (text) {
      candidates.add(text);
    }
  });

  const searchKey = normalizeKey(reference.searchLocation || reference.label);
  const aliases = JUSTDIAL_CITY_ALIASES[searchKey] || [];
  aliases.forEach((alias) => candidates.add(alias));

  return Array.from(candidates);
}

function extractJustdialBusinessUrl(row: Record<string, unknown>) {
  const listingPath = toText(row.an) || toText(row.sharedt_url) || toText(row.weburl);
  if (!listingPath) {
    return null;
  }

  if (/^https?:\/\//i.test(listingPath)) {
    return normalizeJustdialUrl(listingPath);
  }

  return normalizeJustdialUrl(`https://www.justdial.com/${listingPath}`);
}

function combineAddressParts(parts: Array<string | null>) {
  return Array.from(new Set(parts.filter((part): part is string => Boolean(part && part.trim()))))
    .map((part) => part.trim())
    .join(", ") || null;
}

function getRecordTextValue(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = toText(record[key]);
    if (value) {
      return value;
    }
  }

  return null;
}

function escapeOverpassRegex(value: string) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildOverpassAlternation(values: string[]) {
  return Array.from(new Set((values || []).map((value) => String(value || "").trim()).filter(Boolean).map(escapeOverpassRegex))).join("|");
}

function getOpenStreetMapCategoryFilters(category: ProfessionalCategory) {
  switch (category) {
    case "lawyer":
      return { office: ["lawyer", "legal"], name: ["lawyer", "attorney", "advocate", "legal"] };
    case "architect":
      return { office: ["architect", "architecture"], name: ["architect", "architecture"] };
    case "civil_engineer":
      return { office: ["engineer", "consulting_engineer"], name: ["civil engineer", "civil engineering", "building engineer", "engineer"] };
    case "structural_engineer":
      return { office: ["engineer", "consulting_engineer"], name: ["structural engineer", "structural consultant", "rcc consultant", "engineer"] };
    case "interior_designer":
      return { office: ["interior_designer", "designer"], shop: ["interior_design", "interior_decor"], name: ["interior designer", "interior design", "home interiors", "interior decor"] };
    case "contractor":
      return { office: ["contractor", "builder", "construction"], name: ["contractor", "civil contractor", "building contractor", "general contractor", "builder"] };
    case "electrician":
      return { craft: ["electrician", "electrical"], name: ["electrician", "electrical contractor", "wiring"] };
    case "plumber":
      return { craft: ["plumber", "plumbing"], name: ["plumber", "plumbing contractor", "pipe"] };
    case "surveyor":
      return { office: ["surveyor", "survey"], name: ["surveyor", "land surveyor", "quantity surveyor"] };
    case "vastu_consultant":
      return { office: ["consultant", "advisor"], name: ["vastu", "vaastu", "vastu consultant", "vaastu consultant", "feng shui"] };
  }
}

function buildOpenStreetMapQuery(category: ProfessionalCategory, reference: ProfessionalReferencePoint, radiusMeters: number) {
  const filters = getOpenStreetMapCategoryFilters(category);
  const locationLat = reference.latitude.toFixed(6);
  const locationLon = reference.longitude.toFixed(6);
  const radius = Math.max(1000, Math.min(50000, Math.trunc(radiusMeters)));
  const clauses: string[] = [];

  if (filters.office && filters.office.length > 0) {
    clauses.push(`nwr(around:${radius},${locationLat},${locationLon})["office"~"${buildOverpassAlternation(filters.office)}",i];`);
  }

  if (filters.craft && filters.craft.length > 0) {
    clauses.push(`nwr(around:${radius},${locationLat},${locationLon})["craft"~"${buildOverpassAlternation(filters.craft)}",i];`);
  }

  if (filters.shop && filters.shop.length > 0) {
    clauses.push(`nwr(around:${radius},${locationLat},${locationLon})["shop"~"${buildOverpassAlternation(filters.shop)}",i];`);
  }

  if (filters.name.length > 0) {
    clauses.push(`nwr(around:${radius},${locationLat},${locationLon})["name"~"${buildOverpassAlternation(filters.name)}",i];`);
  }

  return `[out:json][timeout:25];\n(\n${clauses.join("\n")}\n);\nout center tags 50;`;
}

function normalizeOpenStreetMapBusinessRecord(element: OpenStreetMapOverpassElement, category: ProfessionalCategory): JustdialBusinessRecord | null {
  const tags = element.tags || {};
  const name = getRecordTextValue(tags, ["name", "brand", "operator"]);
  const latitude = typeof element.lat === "number" && Number.isFinite(element.lat)
    ? element.lat
    : typeof element.center?.lat === "number" && Number.isFinite(element.center.lat)
      ? element.center.lat
      : null;
  const longitude = typeof element.lon === "number" && Number.isFinite(element.lon)
    ? element.lon
    : typeof element.center?.lon === "number" && Number.isFinite(element.center.lon)
      ? element.center.lon
      : null;

  if (!name && latitude === null && longitude === null) {
    return null;
  }

  const address = combineAddressParts([
    getRecordTextValue(tags, ["addr:housenumber", "addr:housename"]),
    getRecordTextValue(tags, ["addr:street", "addr:place"]),
    getRecordTextValue(tags, ["addr:suburb", "addr:neighbourhood"]),
    getRecordTextValue(tags, ["addr:city", "addr:town", "addr:village"]),
    getRecordTextValue(tags, ["addr:state"]),
    getRecordTextValue(tags, ["addr:postcode"]),
  ]);

  const website = getRecordTextValue(tags, ["contact:website", "website", "url"]);
  const phone = getRecordTextValue(tags, ["contact:phone", "phone", "telephone", "contact:mobile", "mobile"]);
  const businessUrl = element.type && element.id ? `https://www.openstreetmap.org/${element.type}/${element.id}` : null;

  return {
    docId: element.type && element.id ? `${element.type}-${element.id}` : null,
    businessUrl,
    name: name || getProfessionalCategorySearchTerms(category)[0] || category,
    rating: null,
    reviewCount: null,
    address,
    phone,
    website,
    latitude,
    longitude,
  };
}

function buildGoogleMapsSearchUrl(searchTerm: string, location: string) {
  const query = encodeURIComponent(`${searchTerm} ${location}`.trim());
  return `https://www.google.com/maps/search/${query}/`;
}

function normalizeApifyGoogleMapsRecord(raw: unknown, category: ProfessionalCategory): JustdialBusinessRecord | null {
  if (!isRecord(raw)) {
    return null;
  }

  const location = isRecord(raw.location) ? raw.location : null;
  const latitude = toNumber(location?.lat) ?? toNumber(findValueInTree(raw, ["latitude", "lat"]));
  const longitude = toNumber(location?.lng) ?? toNumber(findValueInTree(raw, ["longitude", "lng", "lon"]));
  const name = toText(raw.name) || null;
  const businessUrl = toText(raw.url) || null;
  const address = toText(raw.address) || null;
  const phone = toText(raw.phone) || null;
  const website = toText(raw.website) || null;
  const rating = toNumber(raw.rating) ?? null;
  const reviewCount = toNumber(raw.reviewCount) ?? toNumber(findValueInTree(raw, ["reviews", "review_count", "totalReviews", "userRatingsTotal"])) ?? null;

  if (!name && !businessUrl && !address && latitude === null && longitude === null) {
    return null;
  }

  return {
    docId: businessUrl || name || null,
    businessUrl,
    name: name || getProfessionalCategorySearchTerms(category)[0] || category,
    rating,
    reviewCount,
    address,
    phone,
    website,
    latitude,
    longitude,
  };
}

async function fetchApifyDatasetItems(datasetId: string) {
  const response = await fetch(`https://api.apify.com/v2/datasets/${datasetId}/items?clean=true&format=json&token=${encodeURIComponent(APIFY_API_TOKEN)}`);
  return readJsonResponse<unknown>(response, `Apify dataset lookup failed for ${datasetId}`);
}

function normalizePublicSearchRecord(row: Record<string, unknown>, category: string): JustdialBusinessRecord | null {
  const name = toText(row.name) || toText(row.nameln) || toText(row.compRatingln) || null;
  const docId = toText(row.docid) || null;
  const businessUrl = extractJustdialBusinessUrl(row);

  if (!name && !businessUrl && !docId) {
    return null;
  }

  const rating = toNumber(row.compRating) ?? toNumber(row.compRatingln) ?? toNumber(row.rating) ?? null;
  const reviewCount =
    toNumber(row.totJdReviews) ??
    toNumber(row.totalReviews) ??
    toNumber(row.rating_cnt) ??
    toNumber(row.rev) ??
    null;

  const address =
    toText(row.NewAddressln) ||
    combineAddressParts([toText(row.NewAddress), toText(row.area), toText(row.city), toText(row.loccity)]);

  const phone =
    toText(row.VNumber) ||
    toText(row.wpnumber) ||
    toText(row.callalocation) ||
    toText(row.mobile) ||
    null;

  const websiteCandidate = toText(row.website) || toText(row.website_url) || toText(row.externalwebsite);
  const website = websiteCandidate && !/justdial\.com/i.test(websiteCandidate) ? normalizeJustdialUrl(websiteCandidate) : null;

  const latitude = toNumber(row.lat);
  const longitude = toNumber(row.lon);

  return {
    docId,
    businessUrl,
    name: name || category,
    rating,
    reviewCount,
    address,
    phone,
    website,
    latitude,
    longitude,
  };
}

async function fetchJustdialPublicSearchPage(location: string, definition: JustdialPublicCategoryDefinition) {
  const url = buildJustdialPublicCategoryUrl(location, definition);
  const response = await fetch(url, {
    headers: buildJustdialHeaders(),
  });

  if (!response.ok) {
    return [];
  }

  const html = await response.text();
  if (/Noresults found/i.test(html)) {
    return [];
  }

  const nextData = extractNextDataJson(html);
  const table = findJustdialResultTable(nextData);
  if (!table || table.data.length === 0) {
    return [];
  }

  return table.data
    .map((row) => {
      if (!Array.isArray(row)) {
        return null;
      }

      const rowObject = buildRowObject(table.columns, row);
      return normalizePublicSearchRecord(rowObject, definition.categorySlug);
    })
    .filter((value): value is JustdialBusinessRecord => Boolean(value));
}

function buildRapidApiHeaders(apiKey: string) {
  return {
    "Content-Type": "application/json",
    "x-rapidapi-host": JUSTDIAL_RAPIDAPI_HOST,
    "x-rapidapi-key": apiKey,
  };
}

async function readJsonResponse<T>(response: Response, fallbackError: string): Promise<T> {
  const text = await response.text();
  let parsed: unknown = text;

  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = text;
  }

  if (!response.ok) {
    throw new Error(fallbackError);
  }

  return parsed as T;
}

function normalizeBusinessSearchResult(raw: unknown): JustdialBusinessRecord | null {
  if (!isRecord(raw)) {
    return null;
  }

  const businessUrl = normalizeJustdialUrl(
    toText(findValueInTree(raw, ["business_url", "businessUrl", "profile_url", "profileUrl", "listing_url", "listingUrl", "url"])) || null,
  );
  const name =
    toText(findValueInTree(raw, ["name", "business_name", "title", "company_name", "listing_name", "firm_name"])) ||
    (businessUrl ? "Justdial listing" : null);

  if (!name && !businessUrl) {
    return null;
  }

  const website = toText(findValueInTree(raw, ["website", "website_url", "web_url", "webUrl", "official_website"])) || null;
  const normalizedWebsite = website && !website.toLowerCase().includes("justdial.com") ? normalizeJustdialUrl(website) : null;

  return {
    docId: null,
    businessUrl,
    name: name || "Justdial listing",
    rating: toNumber(findValueInTree(raw, ["rating", "avg_rating", "average_rating", "total_rating"])),
    reviewCount: toNumber(findValueInTree(raw, ["review_count", "total_reviews", "reviews", "user_ratings_total", "ratings_count", "total_review"])),
    address: toText(findValueInTree(raw, ["formatted_address", "address", "full_address", "address_line", "location", "street_address"])) || null,
    phone: toText(findValueInTree(raw, ["formatted_phone_number", "international_phone_number", "phone", "phone_number", "contact_number", "mobile", "mobile_number"])) || null,
    website: normalizedWebsite,
    latitude: toNumber(findValueInTree(raw, ["latitude", "lat", "geo_lat", "location_lat", "coordinates_lat"])),
    longitude: toNumber(findValueInTree(raw, ["longitude", "lng", "lon", "geo_lng", "location_lng", "coordinates_lng"])),
  };
}

function normalizeBusinessDetails(raw: unknown): Partial<JustdialBusinessRecord> {
  if (!isRecord(raw)) {
    return {};
  }

  const result: Partial<JustdialBusinessRecord> = {};

  const docId = toText(findValueInTree(raw, ["docid", "docId"]));
  if (docId) {
    result.docId = docId;
  }

  const businessUrl = normalizeJustdialUrl(
    toText(findValueInTree(raw, ["business_url", "businessUrl", "profile_url", "profileUrl", "listing_url", "listingUrl", "url"])) || null,
  );
  if (businessUrl) {
    result.businessUrl = businessUrl;
  }

  const name = toText(findValueInTree(raw, ["name", "business_name", "title", "company_name", "listing_name", "firm_name"]));
  if (name) {
    result.name = name;
  }

  const rating = toNumber(findValueInTree(raw, ["rating", "avg_rating", "average_rating", "total_rating"]));
  if (typeof rating === "number") {
    result.rating = rating;
  }

  const reviewCount = toNumber(findValueInTree(raw, ["review_count", "total_reviews", "reviews", "user_ratings_total", "ratings_count", "total_review"]));
  if (typeof reviewCount === "number") {
    result.reviewCount = reviewCount;
  }

  const address = toText(findValueInTree(raw, ["formatted_address", "address", "full_address", "address_line", "location", "street_address"]));
  if (address) {
    result.address = address;
  }

  const phone = toText(findValueInTree(raw, ["formatted_phone_number", "international_phone_number", "phone", "phone_number", "contact_number", "mobile", "mobile_number"]));
  if (phone) {
    result.phone = phone;
  }

  const website = toText(findValueInTree(raw, ["website", "website_url", "web_url", "webUrl", "official_website"]));
  if (website && !website.toLowerCase().includes("justdial.com")) {
    result.website = normalizeJustdialUrl(website) || website;
  }

  const latitude = toNumber(findValueInTree(raw, ["latitude", "lat", "geo_lat", "location_lat", "coordinates_lat"]));
  if (typeof latitude === "number") {
    result.latitude = latitude;
  }

  const longitude = toNumber(findValueInTree(raw, ["longitude", "lng", "lon", "geo_lng", "location_lng", "coordinates_lng"]));
  if (typeof longitude === "number") {
    result.longitude = longitude;
  }

  return result;
}

export function isJustdialBusinessUrl(value: string | null | undefined) {
  const normalizedUrl = normalizeJustdialUrl(value);
  if (!normalizedUrl) {
    return false;
  }

  try {
    const parsed = new URL(normalizedUrl);
    if (!parsed.hostname.toLowerCase().includes("justdial.com")) {
      return false;
    }

    const pathname = parsed.pathname.replace(/\/+$/g, "");
    return pathname.length > 1 && !/^\/(mybusiness|search)(\/|$)/i.test(pathname);
  } catch {
    return false;
  }
}

export async function geocodeLocation(locationQuery: string): Promise<ProfessionalReferencePoint> {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  url.searchParams.set("q", locationQuery);

  const response = await fetch(url.toString(), {
    headers: buildNominatimHeaders(),
  });
  const payload = await readJsonResponse<NominatimSearchResult[]>(response, `Location lookup failed for ${locationQuery}`);

  if (!Array.isArray(payload) || payload.length === 0) {
    throw new Error(`Could not find a location for ${locationQuery}`);
  }

  const result = payload[0];
  const latitude = toNumber(result?.lat);
  const longitude = toNumber(result?.lon);

  if (typeof latitude !== "number" || typeof longitude !== "number") {
    throw new Error(`Could not resolve coordinates for ${locationQuery}`);
  }

  return {
    latitude,
    longitude,
    label: extractLocationLabel(result?.address, result?.display_name) || locationQuery,
    searchLocation: extractLocationSearchLocation(result?.address, result?.display_name) || locationQuery,
    source: "manual",
  };
}

export async function reverseGeocodeLocation(latitude: number, longitude: number): Promise<ProfessionalReferencePoint> {
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("lat", String(latitude));
  url.searchParams.set("lon", String(longitude));

  const response = await fetch(url.toString(), {
    headers: buildNominatimHeaders(),
  });
  const payload = await readJsonResponse<NominatimSearchResult>(response, "Location lookup failed for current coordinates");

  if (!isRecord(payload)) {
    throw new Error("Could not resolve the current location.");
  }

  return {
    latitude,
    longitude,
    label: extractLocationLabel(payload.address, payload.display_name) || "Current location",
    searchLocation: extractLocationSearchLocation(payload.address, payload.display_name) || "Current location",
    source: "geolocation",
  };
}

export async function searchPublicJustdialBusinesses(
  category: ProfessionalCategory,
  reference: ProfessionalReferencePoint,
): Promise<JustdialBusinessRecord[]> {
  const locationCandidates = collectPublicLocationCandidates(reference);
  const categoryDefinitions = JUSTDIAL_PUBLIC_CATEGORY_PAGES[category] || [];
  const results: JustdialBusinessRecord[] = [];

  for (const definition of categoryDefinitions) {
    let pageResults: JustdialBusinessRecord[] = [];

    for (const location of locationCandidates) {
      pageResults = await fetchJustdialPublicSearchPage(location, definition);
      if (pageResults.length > 0) {
        break;
      }
    }

    results.push(...pageResults);
  }

  return results;
}

export async function searchApifyGoogleMapsBusinesses(
  category: ProfessionalCategory,
  reference: ProfessionalReferencePoint,
): Promise<JustdialBusinessRecord[]> {
  if (!APIFY_API_TOKEN) {
    return [];
  }

  const searchTerms = getProfessionalCategorySearchTerms(category);
  const location = reference.searchLocation || reference.label;
  const startUrls = Array.from(new Set(searchTerms.map((searchTerm) => buildGoogleMapsSearchUrl(searchTerm, location)))).map((url) => ({ url }));

  if (startUrls.length === 0) {
    return [];
  }

  const runResponse = await fetch(`https://api.apify.com/v2/acts/${APIFY_GOOGLE_MAPS_ACTOR_ID}/runs?token=${encodeURIComponent(APIFY_API_TOKEN)}&waitForFinish=120`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": JUSTDIAL_USER_AGENT,
    },
    body: JSON.stringify({ startUrls }),
  });

  const runPayload = await readJsonResponse<unknown>(runResponse, `Apify Google Maps lookup failed for ${category}`);
  const datasetId = toText(findValueInTree(runPayload, ["defaultDatasetId", "datasetId", "default_dataset_id"]));

  if (!datasetId) {
    return [];
  }

  const datasetPayload = await fetchApifyDatasetItems(datasetId);
  if (!Array.isArray(datasetPayload)) {
    return [];
  }

  return datasetPayload
    .map((item) => normalizeApifyGoogleMapsRecord(item, category))
    .filter((value): value is JustdialBusinessRecord => Boolean(value));
}

export async function searchOpenStreetMapBusinesses(
  category: ProfessionalCategory,
  reference: ProfessionalReferencePoint,
  radiusMeters = 50_000,
): Promise<JustdialBusinessRecord[]> {
  const query = buildOpenStreetMapQuery(category, reference, radiusMeters);

  const response = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      Accept: "application/json",
      "User-Agent": JUSTDIAL_USER_AGENT,
    },
    body: new URLSearchParams({ data: query }).toString(),
  });

  const payload = await readJsonResponse<OpenStreetMapOverpassResponse>(response, `OpenStreetMap lookup failed for ${category}`);
  if (!payload || !Array.isArray(payload.elements)) {
    return [];
  }

  return payload.elements
    .map((element) => normalizeOpenStreetMapBusinessRecord(element, category))
    .filter((value): value is JustdialBusinessRecord => Boolean(value));
}

export async function searchJustdialBusinesses(
  searchTerm: string,
  locationLabel: string,
  pageNumber: number,
  apiKey: string,
): Promise<JustdialBusinessRecord[]> {
  const url = new URL(`${JUSTDIAL_RAPIDAPI_BASE_URL}/search`);
  url.searchParams.set("search_term", searchTerm);
  url.searchParams.set("location", locationLabel);
  url.searchParams.set("page_number", String(pageNumber));

  const response = await fetch(url.toString(), {
    headers: buildRapidApiHeaders(apiKey),
  });
  const payload = await readJsonResponse<unknown>(response, `Search failed for ${searchTerm}`);

  const items = extractSearchItems(payload);
  if (items.length === 0) {
    const errorMessage = extractErrorMessage(payload);
    if (errorMessage) {
      throw new Error(errorMessage);
    }

    return [];
  }

  return items
    .map((item) => normalizeBusinessSearchResult(item))
    .filter((value): value is JustdialBusinessRecord => Boolean(value));
}

export async function fetchJustdialBusinessDetails(businessUrl: string, apiKey: string): Promise<Partial<JustdialBusinessRecord> | null> {
  if (!apiKey) {
    return null;
  }

  const normalizedBusinessUrl = normalizeJustdialUrl(businessUrl);
  if (!normalizedBusinessUrl) {
    return null;
  }

  const response = await fetch(`${JUSTDIAL_RAPIDAPI_BASE_URL}/fetch_profile`, {
    method: "POST",
    headers: buildRapidApiHeaders(apiKey),
    body: JSON.stringify({ business_url: normalizedBusinessUrl }),
  });
  const payload = await readJsonResponse<unknown>(response, `Profile lookup failed for ${businessUrl}`);

  const errorMessage = extractErrorMessage(payload);
  if (errorMessage && !isRecord(payload)) {
    throw new Error(errorMessage);
  }

  const details = normalizeBusinessDetails(payload);
  if (errorMessage && Object.keys(details).length === 0) {
    throw new Error(errorMessage);
  }

  return details;
}
