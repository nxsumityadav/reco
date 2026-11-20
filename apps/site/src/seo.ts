/** Search and answer-engine metadata: keywords, JSON-LD builders, shared facts. */

export const SITE_NAME = "Reco";
export const SUPPORT_EMAIL = "wrk.sumit@gmail.com";
export const TAGLINE = "The personal AI agent that gets your money back";
export const SUMMARY =
  "Reco is a personal AI agent for consumers in India. It gets brands to honour refunds, warranties, cancellations and compensation by writing emails, filling complaint forms and following up, with your approval on every message. It runs on your Mac, is open source, and keeps your data private.";

/** What people actually type, per page. Used in meta keywords and JSON-LD. */
export const KEYWORDS: Record<string, string[]> = {
  home: [
    "consumer complaint India",
    "get refund from company",
    "AI agent for refunds",
    "warranty claim India",
    "how to complain to Flipkart",
    "Amazon refund not received",
    "consumer rights India",
    "personal AI assistant India",
  ],
  "use-cases": ["consumer complaint examples", "refund help India", "AI consumer assistant"],
  "refund-recovery": ["refund not received", "refund stuck in process", "Flipkart refund not received", "Amazon refund delay", "failed UPI refund", "how to get refund from company"],
  compensation: ["compensation for late delivery", "deficiency in service compensation", "damaged product replacement", "consumer compensation India"],
  "insurance-claims": ["insurance claim rejected", "health insurance claim delay", "Bima Bharosa complaint", "insurance ombudsman complaint", "IRDAI complaint"],
  "travel-assistant": ["travel booking refund", "MakeMyTrip refund", "IRCTC TDR refund", "travel assistant AI", "hotel booking cancellation refund"],
  "flight-compensation": ["flight cancellation compensation India", "DGCA compensation rules", "denied boarding compensation", "IndiGo refund", "Air India compensation", "AirSewa complaint", "flight delay compensation India"],
  "lost-baggage": ["lost baggage claim", "delayed baggage compensation", "damaged baggage claim airline", "Air India lost baggage", "IndiGo baggage claim", "Montreal Convention baggage"],
  "hotel-refunds": ["hotel refund complaint", "OYO refund", "hotel overbooking compensation", "booking.com refund India", "Airbnb refund"],
  "rental-refunds": ["security deposit refund", "car rental deposit not refunded", "Zoomcar deposit refund", "landlord not returning deposit India"],
  cancellations: ["cancel gym membership", "how to cancel membership", "cancel order refund", "cancellation not processed"],
  subscriptions: ["cancel subscription India", "stop UPI autopay", "cancel e-mandate", "refund after auto renewal", "unwanted subscription charges"],
  "negotiate-bills": ["reduce broadband bill", "credit card annual fee waiver", "lower mobile bill", "DTH bill reduce", "negotiate bills India"],
  "ecommerce-disputes": ["Flipkart complaint", "Amazon complaint", "wrong product delivered", "fake product received", "order marked delivered not received", "e-commerce grievance officer"],
  "traffic-challan-disputes": ["wrong e-challan", "dispute traffic challan", "e-challan complaint", "challan for wrong vehicle", "parking fine dispute"],
  "complaint-filing": ["consumer complaint online India", "National Consumer Helpline complaint", "e-Daakhil", "RBI ombudsman complaint", "file complaint against company India"],
  inquiries: ["check product availability", "service centre status", "compare prices stores", "AI assistant to contact stores"],
  appointments: ["book service centre appointment", "technician visit booking", "Samsung service request", "warranty repair booking"],
};

type Json = Record<string, unknown>;

export const organization = (origin: string): Json => ({
  "@type": "Organization",
  "@id": `${origin}/#org`,
  name: SITE_NAME,
  url: origin,
  logo: `${origin}/logo.png`,
  email: SUPPORT_EMAIL,
  areaServed: "IN",
  description: SUMMARY,
});

export const softwareApp = (origin: string): Json => ({
  "@type": "SoftwareApplication",
  "@id": `${origin}/#app`,
  name: SITE_NAME,
  applicationCategory: "LifestyleApplication",
  operatingSystem: "macOS",
  description: SUMMARY,
  url: origin,
  offers: { "@type": "Offer", price: "0", priceCurrency: "INR", description: "Free to start, with a daily allowance" },
  publisher: { "@id": `${origin}/#org` },
  featureList: [
    "Writes and sends emails from your own account",
    "Browses websites and fills complaint forms",
    "Drafts posts on X and LinkedIn",
    "Prepares National Consumer Helpline, RBI and IRDAI complaints",
    "Follows up automatically",
    "Approval before every message",
    "Runs locally on your Mac",
  ],
});

/** The launch film in the home hero, for video results and answer engines. */
export const launchFilm = (origin: string): Json => ({
  "@type": "VideoObject",
  name: "Meet Reco: your personal agent for refunds, warranties and cancellations",
  description: "A one-minute film, narrated in Hinglish, on how Reco chases a brand until your refund or claim is sorted.",
  thumbnailUrl: `${origin}/film/reco-hero-poster.jpg`,
  contentUrl: `${origin}/film/reco-hero-1080.mp4`,
  uploadDate: "2026-11-20",
  duration: "PT59S",
  inLanguage: "hi-IN",
  publisher: { "@id": `${origin}/#org` },
});

export const website = (origin: string): Json => ({
  "@type": "WebSite",
  "@id": `${origin}/#site`,
  name: SITE_NAME,
  url: origin,
  inLanguage: "en-IN",
  publisher: { "@id": `${origin}/#org` },
});

export const faqPage = (faqs: { q: string; a: string }[]): Json => ({
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
});

export const howTo = (name: string, steps: { title: string; body: string }[]): Json => ({
  "@type": "HowTo",
  name,
  step: steps.map((s, i) => ({ "@type": "HowToStep", position: i + 1, name: s.title, text: s.body })),
});

export const breadcrumbs = (origin: string, items: [string, string][]): Json => ({
  "@type": "BreadcrumbList",
  itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${origin}${path}` })),
});
