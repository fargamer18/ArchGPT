export type ProfessionalCategory =
  | "lawyer"
  | "architect"
  | "civil_engineer"
  | "structural_engineer"
  | "interior_designer"
  | "contractor"
  | "electrician"
  | "plumber"
  | "surveyor"
  | "vastu_consultant";

export type ProfessionalCategoryDefinition = {
  category: ProfessionalCategory;
  label: string;
  aliases: string[];
  searchTerms: string[];
};

export type ProfessionalReferencePoint = {
  latitude: number;
  longitude: number;
  label: string;
  searchLocation?: string;
  source: "geolocation" | "manual";
};

export type ProfessionalSearchRequest = {
  latitude?: number | null;
  longitude?: number | null;
  locationQuery?: string;
  categories?: ProfessionalCategory[];
  limit?: number;
  radiusMeters?: number;
};

export type ProfessionalSearchResult = {
  placeId: string;
  name: string;
  category: ProfessionalCategory;
  rating: number | null;
  userRatingsTotal: number | null;
  distanceMeters: number;
  distanceLabel: string;
  score: number;
  address: string | null;
  phone: string | null;
  website: string | null;
  mapsUrl: string;
  latitude: number | null;
  longitude: number | null;
  searchTerms: string[];
};

export const PROFESSIONAL_CATEGORY_DEFINITIONS: ProfessionalCategoryDefinition[] = [
  {
    category: "lawyer",
    label: "Lawyer",
    aliases: ["lawyer", "attorney", "legal"],
    searchTerms: ["lawyer", "attorney", "law firm", "legal consultant"],
  },
  {
    category: "architect",
    label: "Architect",
    aliases: ["architect", "architecture"],
    searchTerms: ["architect", "architecture firm", "architectural consultant"],
  },
  {
    category: "civil_engineer",
    label: "Civil Engineer",
    aliases: ["civil engineer", "civil engineering", "civil consultant"],
    searchTerms: ["civil engineer", "civil engineering consultant", "building engineer"],
  },
  {
    category: "structural_engineer",
    label: "Structural Engineer",
    aliases: ["structural engineer", "structural consultant"],
    searchTerms: ["structural engineer", "structural consultant", "rcc consultant"],
  },
  {
    category: "interior_designer",
    label: "Interior Designer",
    aliases: ["interior designer", "interior decorator"],
    searchTerms: ["interior designer", "interior design firm", "home interior"],
  },
  {
    category: "contractor",
    label: "Contractor",
    aliases: ["contractor", "building contractor", "civil contractor"],
    searchTerms: ["building contractor", "civil contractor", "general contractor"],
  },
  {
    category: "electrician",
    label: "Electrician",
    aliases: ["electrician", "electrical contractor"],
    searchTerms: ["electrician", "electrical contractor", "wiring contractor"],
  },
  {
    category: "plumber",
    label: "Plumber",
    aliases: ["plumber", "plumbing contractor"],
    searchTerms: ["plumber", "plumbing contractor", "plumbing service"],
  },
  {
    category: "surveyor",
    label: "Surveyor",
    aliases: ["surveyor", "land surveyor", "quantity surveyor"],
    searchTerms: ["land surveyor", "quantity surveyor", "property surveyor"],
  },
  {
    category: "vastu_consultant",
    label: "Vastu Consultant",
    aliases: ["vastu consultant", "vaastu consultant", "vastu shastra"],
    searchTerms: ["vastu consultant", "vaastu consultant", "vastu shastra consultant"],
  },
];

export const PROFESSIONAL_CATEGORY_ORDER = PROFESSIONAL_CATEGORY_DEFINITIONS.map((definition) => definition.category);

const PROFESSIONAL_CATEGORY_LABELS: Record<ProfessionalCategory, string> = PROFESSIONAL_CATEGORY_DEFINITIONS.reduce(
  (labels, definition) => {
    labels[definition.category] = definition.label;
    return labels;
  },
  {} as Record<ProfessionalCategory, string>,
);

const PROFESSIONAL_CATEGORY_LOOKUP = PROFESSIONAL_CATEGORY_DEFINITIONS.reduce((lookup, definition) => {
  const keys = [definition.category, definition.label, ...definition.aliases, ...definition.searchTerms];

  keys.forEach((key) => {
    const normalized = normalizeProfessionalCategoryKey(key);
    if (normalized) {
      lookup.set(normalized, definition.category);
    }
  });

  return lookup;
}, new Map<string, ProfessionalCategory>());

function normalizeProfessionalCategoryKey(value: string) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function getProfessionalCategoryDefinition(category: ProfessionalCategory) {
  return PROFESSIONAL_CATEGORY_DEFINITIONS.find((definition) => definition.category === category) || null;
}

export function getProfessionalCategorySearchTerms(category: ProfessionalCategory) {
  return getProfessionalCategoryDefinition(category)?.searchTerms || [];
}

export const PROFESSIONAL_SCORE_WEIGHTS = {
  rating: 1000,
  reviews: 1.5,
  distanceKm: 10,
} as const;

export function normalizeProfessionalCategory(value: string): ProfessionalCategory | null {
  const normalized = normalizeProfessionalCategoryKey(value);
  return PROFESSIONAL_CATEGORY_LOOKUP.get(normalized) || null;
}

export function normalizeProfessionalCategories(
  values: unknown,
  fallback: ProfessionalCategory[] = PROFESSIONAL_CATEGORY_ORDER,
): ProfessionalCategory[] {
  const candidateValues = Array.isArray(values) ? values : fallback;
  const categories = candidateValues
    .map((value) => normalizeProfessionalCategory(String(value || "")))
    .filter((value): value is ProfessionalCategory => Boolean(value));

  return Array.from(new Set(categories)).slice(0, PROFESSIONAL_CATEGORY_ORDER.length);
}

export function getProfessionalCategoryLabel(category: ProfessionalCategory) {
  return PROFESSIONAL_CATEGORY_LABELS[category] || category;
}

export function haversineDistanceMeters(
  start: { latitude: number; longitude: number },
  end: { latitude: number; longitude: number },
) {
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const earthRadiusMeters = 6_371_000;
  const latitudeDelta = toRadians(end.latitude - start.latitude);
  const longitudeDelta = toRadians(end.longitude - start.longitude);
  const startLatitudeRadians = toRadians(start.latitude);
  const endLatitudeRadians = toRadians(end.latitude);

  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(startLatitudeRadians) * Math.cos(endLatitudeRadians) * Math.sin(longitudeDelta / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.max(0, earthRadiusMeters * c);
}

export function formatProfessionalDistance(distanceMeters: number) {
  const safeDistance = Math.max(0, Number(distanceMeters) || 0);
  if (safeDistance < 1000) {
    return `${Math.round(safeDistance)} m`;
  }

  return `${(safeDistance / 1000).toFixed(safeDistance < 10_000 ? 1 : 0).replace(/\.0$/, "")} km`;
}

export function buildProfessionalMapsUrl(listingUrl: string, _name: string) {
  void _name;
  const candidateUrl = String(listingUrl || "").trim();
  if (!candidateUrl) {
    return "https://www.justdial.com/";
  }

  if (/^https?:\/\//i.test(candidateUrl)) {
    return candidateUrl;
  }

  if (/^\/\//.test(candidateUrl)) {
    return `https:${candidateUrl}`;
  }

  if (/^www\./i.test(candidateUrl)) {
    return `https://${candidateUrl}`;
  }

  if (/^\/.+/.test(candidateUrl)) {
    return `https://www.justdial.com${candidateUrl}`;
  }

  if (/justdial\.com/i.test(candidateUrl)) {
    return `https://${candidateUrl.replace(/^https?:\/\//i, "")}`;
  }

  return "https://www.justdial.com/";
}

export function buildProfessionalScore(input: {
  rating?: number | null;
  userRatingsTotal?: number | null;
  distanceMeters: number;
}) {
  const rating = typeof input.rating === "number" && Number.isFinite(input.rating) ? Math.max(0, Math.min(5, input.rating)) : 0;
  const reviews = typeof input.userRatingsTotal === "number" && Number.isFinite(input.userRatingsTotal) ? Math.max(0, input.userRatingsTotal) : 0;
  const distanceKm = Math.max(0, Number(input.distanceMeters) || 0) / 1000;

  return (
    rating * PROFESSIONAL_SCORE_WEIGHTS.rating +
    Math.min(reviews, 500) * PROFESSIONAL_SCORE_WEIGHTS.reviews -
    Math.min(distanceKm, 100) * PROFESSIONAL_SCORE_WEIGHTS.distanceKm
  );
}

export function sortProfessionalResults(results: ProfessionalSearchResult[]) {
  return [...results].sort((left, right) => {
    const leftRating = typeof left.rating === "number" && Number.isFinite(left.rating) ? left.rating : 0;
    const rightRating = typeof right.rating === "number" && Number.isFinite(right.rating) ? right.rating : 0;
    if (rightRating !== leftRating) {
      return rightRating - leftRating;
    }

    const leftReviews = typeof left.userRatingsTotal === "number" && Number.isFinite(left.userRatingsTotal) ? left.userRatingsTotal : 0;
    const rightReviews = typeof right.userRatingsTotal === "number" && Number.isFinite(right.userRatingsTotal) ? right.userRatingsTotal : 0;
    if (rightReviews !== leftReviews) {
      return rightReviews - leftReviews;
    }

    if (left.distanceMeters !== right.distanceMeters) {
      return left.distanceMeters - right.distanceMeters;
    }

    if (right.score !== left.score) {
      return right.score - left.score;
    }

    return left.name.localeCompare(right.name);
  });
}

export function dedupeProfessionalResults(results: ProfessionalSearchResult[]) {
  const merged = new Map<string, ProfessionalSearchResult>();

  results.forEach((result) => {
    const existing = merged.get(result.placeId);
    if (!existing) {
      merged.set(result.placeId, {
        ...result,
        searchTerms: Array.from(new Set(result.searchTerms || [])),
      });
      return;
    }

    const current = sortProfessionalResults([existing, result])[0] || existing;
    merged.set(result.placeId, {
      ...current,
      searchTerms: Array.from(new Set([...(existing.searchTerms || []), ...(result.searchTerms || [])])),
    });
  });

  return Array.from(merged.values());
}

export const BACKUP_PROFESSIONALS: ProfessionalSearchResult[] = [
  {
    placeId: "backup-lawyer-1",
    name: "Vakilsearch (Zippserv)",
    category: "lawyer",
    rating: 4.8,
    userRatingsTotal: 1250,
    distanceMeters: 5000,
    distanceLabel: "5 km",
    score: 4800,
    address: "HSR Layout, Bengaluru, Karnataka",
    phone: "080-4710-8080",
    website: "https://vakilsearch.com",
    mapsUrl: "https://www.google.com/maps/search/Vakilsearch+Bangalore",
    latitude: 12.9128,
    longitude: 77.6388,
    searchTerms: ["lawyer"],
  },
  {
    placeId: "backup-architect-1",
    name: "Informed Architects",
    category: "architect",
    rating: 4.9,
    userRatingsTotal: 340,
    distanceMeters: 3200,
    distanceLabel: "3.2 km",
    score: 4900,
    address: "Indiranagar, Bengaluru, Karnataka",
    phone: "098450 12345",
    website: "https://informedarchitects.com",
    mapsUrl: "https://www.google.com/maps/search/Informed+Architects+Bangalore",
    latitude: 12.9716,
    longitude: 77.6412,
    searchTerms: ["architect"],
  },
  {
    placeId: "backup-civil-1",
    name: "Tata Projects Limited",
    category: "civil_engineer",
    rating: 4.7,
    userRatingsTotal: 2100,
    distanceMeters: 8000,
    distanceLabel: "8 km",
    score: 4700,
    address: "Whitefield, Bengaluru, Karnataka",
    phone: "080-6748-1000",
    website: "https://www.tataprojects.com",
    mapsUrl: "https://www.google.com/maps/search/Tata+Projects+Bangalore",
    latitude: 12.9698,
    longitude: 77.7499,
    searchTerms: ["civil engineer"],
  },
  {
    placeId: "backup-structural-1",
    name: "Strudcom Structural Consultants",
    category: "structural_engineer",
    rating: 4.6,
    userRatingsTotal: 180,
    distanceMeters: 4500,
    distanceLabel: "4.5 km",
    score: 4600,
    address: "Jayanagar, Bengaluru, Karnataka",
    phone: "080-2664-1234",
    website: null,
    mapsUrl: "https://www.google.com/maps/search/Structural+Consultants+Bangalore",
    latitude: 12.9307,
    longitude: 77.5838,
    searchTerms: ["structural engineer"],
  },
  {
    placeId: "backup-interior-1",
    name: "Livspace Bengaluru",
    category: "interior_designer",
    rating: 4.5,
    userRatingsTotal: 4500,
    distanceMeters: 2000,
    distanceLabel: "2 km",
    score: 4500,
    address: "Koramangala, Bengaluru, Karnataka",
    phone: "1800-309-0930",
    website: "https://www.livspace.com",
    mapsUrl: "https://www.google.com/maps/search/Livspace+Bangalore",
    latitude: 12.9352,
    longitude: 77.6245,
    searchTerms: ["interior designer"],
  },
  {
    placeId: "backup-contractor-1",
    name: "L&T Construction",
    category: "contractor",
    rating: 4.8,
    userRatingsTotal: 8900,
    distanceMeters: 12000,
    distanceLabel: "12 km",
    score: 4800,
    address: "Hebbal, Bengaluru, Karnataka",
    phone: "080-2211-5000",
    website: "https://www.lntecc.com",
    mapsUrl: "https://www.google.com/maps/search/LT+Construction+Bangalore",
    latitude: 13.0358,
    longitude: 77.597,
    searchTerms: ["contractor"],
  },
  {
    placeId: "backup-vastu-1",
    name: "Vastu Shastra Consultant - Dr. Smita",
    category: "vastu_consultant",
    rating: 4.9,
    userRatingsTotal: 520,
    distanceMeters: 1500,
    distanceLabel: "1.5 km",
    score: 4900,
    address: "Malleswaram, Bengaluru, Karnataka",
    phone: "099001 23456",
    website: "https://www.vastuconsultant.com",
    mapsUrl: "https://www.google.com/maps/search/Vastu+Consultant+Bangalore",
    latitude: 12.9917,
    longitude: 77.5712,
    searchTerms: ["vastu consultant"],
  }
];

export function getBackupProfessionals(categories: ProfessionalCategory[]): ProfessionalSearchResult[] {
  return BACKUP_PROFESSIONALS.filter(p => categories.includes(p.category));
}
