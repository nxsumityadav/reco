/**
 * Brand directory: who to contact at each company, and where that came from.
 *
 * Seeded with official domains only. Contacts (support, grievance officer, nodal officer,
 * social handles, CIN, directors) are filled in by the agent from the brand's own site or a
 * government registry, always with the source URL, so a wrong or phishing address can't get in.
 */

export interface BrandContact {
  value: string;
  sourceUrl: string;
  verifiedAt: string; // ISO date
}

export interface BrandRecord {
  name: string;
  domains: string[]; // official domains; emails and sources must be on one of these (or a registry)
  sector: string;
  support?: BrandContact;
  grievanceOfficer?: BrandContact; // Consumer Protection (E-Commerce) Rules, 2020, rule 4(5)
  nodalOfficer?: BrandContact;
  xHandle?: BrandContact;
  linkedin?: BrandContact;
  cin?: BrandContact; // Corporate Identification Number (MCA)
  directors?: BrandContact; // comma-separated, from MCA filings
}

export type BrandField = Exclude<keyof BrandRecord, "name" | "domains" | "sector">;
export const BRAND_FIELDS: BrandField[] = ["support", "grievanceOfficer", "nodalOfficer", "xHandle", "linkedin", "cin", "directors"];

/** Government and registry sites accepted as sources for any brand. */
export const REGISTRY_DOMAINS = ["mca.gov.in", "consumerhelpline.gov.in", "edaakhil.nic.in", "consumeraffairs.nic.in"];

export const BRAND_SEED: BrandRecord[] = [
  { name: "Flipkart", domains: ["flipkart.com"], sector: "E-commerce" },
  { name: "Amazon India", domains: ["amazon.in"], sector: "E-commerce" },
  { name: "Myntra", domains: ["myntra.com"], sector: "Fashion" },
  { name: "Meesho", domains: ["meesho.com"], sector: "E-commerce" },
  { name: "Ajio", domains: ["ajio.com"], sector: "Fashion" },
  { name: "Nykaa", domains: ["nykaa.com"], sector: "Beauty" },
  { name: "Tata CLiQ", domains: ["tatacliq.com"], sector: "E-commerce" },
  { name: "JioMart", domains: ["jiomart.com"], sector: "Grocery" },
  { name: "BigBasket", domains: ["bigbasket.com"], sector: "Grocery" },
  { name: "Blinkit", domains: ["blinkit.com"], sector: "Quick commerce" },
  { name: "Zepto", domains: ["zeptonow.com"], sector: "Quick commerce" },
  { name: "Swiggy", domains: ["swiggy.com"], sector: "Food delivery" },
  { name: "Zomato", domains: ["zomato.com"], sector: "Food delivery" },
  { name: "Croma", domains: ["croma.com"], sector: "Electronics" },
  { name: "Reliance Digital", domains: ["reliancedigital.in"], sector: "Electronics" },
  { name: "Samsung India", domains: ["samsung.com"], sector: "Electronics" },
  { name: "Xiaomi India", domains: ["mi.com"], sector: "Electronics" },
  { name: "OnePlus India", domains: ["oneplus.in"], sector: "Electronics" },
  { name: "Cult.fit", domains: ["cult.fit"], sector: "Fitness" },
  { name: "MakeMyTrip", domains: ["makemytrip.com"], sector: "Travel" },
  { name: "IndiGo", domains: ["goindigo.in"], sector: "Airline" },
  { name: "Ola", domains: ["olacabs.com"], sector: "Mobility" },
  { name: "Airtel", domains: ["airtel.in"], sector: "Telecom" },
  { name: "Jio", domains: ["jio.com"], sector: "Telecom" },
];

/** India-wide consumer channels. Stable public numbers, safe to hardcode. */
export const NATIONAL_CHANNELS = {
  consumerHelpline: { web: "https://consumerhelpline.gov.in", tollFree: "1800-11-4000", shortCode: "1915" },
  eDaakhil: { web: "https://edaakhil.nic.in" },
};

function host(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.hostname.toLowerCase().replace(/^www\./, "") : null;
  } catch {
    return null;
  }
}

const onDomain = (h: string, d: string) => h === d || h.endsWith(`.${d}`);

/** Rules for accepting a contact into the directory. Returns an error message, or null if OK. */
export function checkContact(brand: BrandRecord, field: BrandField, value: string, sourceUrl: string): string | null {
  const src = host(sourceUrl);
  if (!src) return "The source must be an https URL.";
  const official = brand.domains.some((d) => onDomain(src, d));
  const registry = REGISTRY_DOMAINS.some((d) => onDomain(src, d));
  if (!official && !registry) return `The source must be on ${brand.domains.join(" or ")} or a government registry, not ${src}.`;

  if (field === "support" || field === "grievanceOfficer" || field === "nodalOfficer") {
    const email = value.match(/[^\s@<>]+@([^\s@<>]+)/);
    if (email && !brand.domains.some((d) => onDomain(email[1].toLowerCase(), d))) {
      return `That email isn't on ${brand.name}'s own domain. Reco only saves brand emails on ${brand.domains.join(", ")}.`;
    }
  }
  if (field === "cin" && !/^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/.test(value.trim())) return "That isn't a valid CIN format.";
  if (field === "cin" || field === "directors") {
    if (!registry && !official) return "Company details must come from MCA or the brand's own site.";
  }
  return null;
}

export function findBrand(directory: BrandRecord[], name: string): BrandRecord | undefined {
  const n = name.trim().toLowerCase();
  return directory.find((b) => b.name.toLowerCase() === n || b.name.toLowerCase().startsWith(n) || b.domains.some((d) => d.startsWith(n)));
}
