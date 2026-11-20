/**
 * Where Reco looks for Indian case law, and how much each source can be trusted. The court's own
 * copy and full-text databases (Indian Kanoon, AdvocateKhoj, CaseMine) can verify a judgment before
 * Reco cites it; news reporters (LiveLaw, Bar & Bench) only point to one.
 */
export interface LegalSource {
  domain: string;
  name: string;
  /**
   * official: the court's or government's own copy (verifies). fulltext: a database carrying the
   * whole judgment text (verifies, official copy preferred). reporter: news and summaries (leads only).
   */
  kind: "official" | "fulltext" | "reporter";
}

export const LEGAL_SOURCES: LegalSource[] = [
  // Courts
  { domain: "sci.gov.in", name: "Supreme Court of India", kind: "official" },
  { domain: "judgments.ecourts.gov.in", name: "eCourts judgments (High Courts)", kind: "official" },
  { domain: "ecourts.gov.in", name: "eCourts", kind: "official" },
  // Consumer commissions
  { domain: "ejagriti.gov.in", name: "e-Jagriti (consumer commissions)", kind: "official" },
  { domain: "ncdrc.nic.in", name: "National Consumer Commission", kind: "official" },
  { domain: "confonet.nic.in", name: "CONFONET (consumer commissions)", kind: "official" },
  // Tribunals
  { domain: "nclt.gov.in", name: "NCLT", kind: "official" },
  { domain: "nclat.nic.in", name: "NCLAT", kind: "official" },
  { domain: "greentribunal.gov.in", name: "National Green Tribunal", kind: "official" },
  { domain: "itat.gov.in", name: "ITAT", kind: "official" },
  { domain: "cgat.gov.in", name: "Central Administrative Tribunal", kind: "official" },
  { domain: "drt.gov.in", name: "Debts Recovery Tribunals", kind: "official" },
  { domain: "aptel.gov.in", name: "APTEL", kind: "official" },
  { domain: "sat.gov.in", name: "Securities Appellate Tribunal", kind: "official" },
  { domain: "tdsat.gov.in", name: "TDSAT (telecom)", kind: "official" },
  // Statutes and regulators
  { domain: "indiacode.nic.in", name: "India Code (statutes)", kind: "official" },
  { domain: "egazette.gov.in", name: "Gazette of India", kind: "official" },
  { domain: "consumeraffairs.nic.in", name: "Department of Consumer Affairs", kind: "official" },
  { domain: "rbi.org.in", name: "Reserve Bank of India", kind: "official" },
  { domain: "trai.gov.in", name: "TRAI", kind: "official" },
  { domain: "irdai.gov.in", name: "IRDAI", kind: "official" },
  // Full-text databases
  { domain: "indiankanoon.org", name: "Indian Kanoon", kind: "fulltext" },
  { domain: "advocatekhoj.com", name: "AdvocateKhoj", kind: "fulltext" },
  { domain: "casemine.com", name: "CaseMine", kind: "fulltext" },
  // Reporters
  { domain: "livelaw.in", name: "LiveLaw", kind: "reporter" },
  { domain: "barandbench.com", name: "Bar & Bench", kind: "reporter" },
  { domain: "scobserver.in", name: "Supreme Court Observer", kind: "reporter" },
  { domain: "verdictum.in", name: "Verdictum", kind: "reporter" },
  { domain: "latestlaws.com", name: "LatestLaws", kind: "reporter" },
];

/** High Court sites all sit under these government domains. */
const OFFICIAL_SUFFIXES = [".gov.in", ".nic.in"];

export const LEGAL_DOMAINS = LEGAL_SOURCES.map((s) => s.domain);

export function legalSourceOf(url: string): { domain: string; name: string; kind: LegalSource["kind"] | "other" } {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return { domain: url, name: url, kind: "other" };
  }
  const known = LEGAL_SOURCES.find((s) => host === s.domain || host.endsWith(`.${s.domain}`));
  if (known) return known;
  if (OFFICIAL_SUFFIXES.some((s) => host.endsWith(s)) && /court|hc|judic|ecourt|tribunal/.test(host)) return { domain: host, name: host, kind: "official" };
  return { domain: host, name: host, kind: "other" };
}

/** Is this a court or government site, so a judgment read there counts as verified? */
export const isOfficialLegal = (url: string) => legalSourceOf(url).kind === "official";

/** Official copies and full-text databases both carry the judgment itself, so both can verify. */
export const canVerify = (url: string) => ["official", "fulltext"].includes(legalSourceOf(url).kind);

/** Domains to search per kind of forum. */
export const FORUM_SITES: Record<string, string[]> = {
  any: ["indiankanoon.org", "sci.gov.in", "judgments.ecourts.gov.in", "ejagriti.gov.in", "livelaw.in"],
  supreme_court: ["sci.gov.in", "indiankanoon.org", "livelaw.in", "scobserver.in"],
  high_court: ["judgments.ecourts.gov.in", "indiankanoon.org", "livelaw.in", "advocatekhoj.com"],
  consumer_commission: ["ejagriti.gov.in", "ncdrc.nic.in", "confonet.nic.in", "indiankanoon.org", "livelaw.in"],
  tribunal: ["nclt.gov.in", "nclat.nic.in", "tdsat.gov.in", "greentribunal.gov.in", "indiankanoon.org", "livelaw.in"],
  statute: ["indiacode.nic.in", "egazette.gov.in", "consumeraffairs.nic.in", "rbi.org.in"],
  databases: ["indiankanoon.org", "advocatekhoj.com", "casemine.com"],
};
