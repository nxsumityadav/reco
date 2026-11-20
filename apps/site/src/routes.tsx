import type { ReactNode } from "react";
import { HOME_FAQS, HOME_STEPS, Home } from "@/pages/home";
import { UseCasePage } from "@/pages/use-case";
import { UseCasesIndex } from "@/pages/use-cases";
import { DownloadPage } from "@/pages/download";
import { AboutPage } from "@/pages/about";
import { Privacy, Terms } from "@/pages/legal";
import { NotFound } from "@/pages/not-found";
import { CATEGORIES, USE_CASES } from "@/data/use-cases";
import { KEYWORDS, SITE_NAME, breadcrumbs, faqPage, howTo, launchFilm, organization, softwareApp, website } from "@/seo";

type Json = Record<string, unknown>;

export type Route = {
  path: string;
  /** Full <title>. */
  title: string;
  description: string;
  keywords?: string[];
  jsonLd?: (origin: string) => Json[];
  render: () => ReactNode;
  noindex?: boolean;
};

const home: Route = {
  path: "/",
  title: "Reco · Your personal agent for refunds, warranties and cancellations",
  description:
    "The brand has a support team. Now you do too. Reco gets Flipkart, Amazon, IndiGo and others to honour refunds, warranties, returns and cancellations, escalating until it's sorted. Private, made in India.",
  keywords: KEYWORDS.home,
  jsonLd: (o) => [organization(o), website(o), softwareApp(o), launchFilm(o), faqPage(HOME_FAQS), howTo("How to get a refund or claim with Reco", HOME_STEPS)],
  render: () => <Home />,
};

const useCasesIndex: Route = {
  path: "/use-cases",
  title: "Use cases · Refunds, travel claims, cancellations and complaints | Reco",
  description:
    "What Reco can do for you: refunds, flight compensation, lost baggage, cancelling subscriptions, e-commerce disputes, consumer complaints and more, across India.",
  keywords: KEYWORDS["use-cases"],
  jsonLd: (o) => [
    breadcrumbs(o, [["Home", "/"], ["Use cases", "/use-cases"]]),
    {
      "@type": "ItemList",
      itemListElement: USE_CASES.map((u, i) => ({ "@type": "ListItem", position: i + 1, name: u.name, url: `${o}/use-cases/${u.slug}` })),
    },
  ],
  render: () => <UseCasesIndex />,
};

const useCaseRoutes: Route[] = USE_CASES.map((u) => ({
  path: `/use-cases/${u.slug}`,
  title: `${u.title} | ${SITE_NAME}`,
  description: u.description,
  keywords: KEYWORDS[u.slug],
  jsonLd: (o) => [
    breadcrumbs(o, [
      ["Home", "/"],
      ["Use cases", "/use-cases"],
      [u.name, `/use-cases/${u.slug}`],
    ]),
    faqPage(u.faqs),
    howTo(u.title, u.steps),
  ],
  render: () => <UseCasePage useCase={u} />,
}));

const pages: Route[] = [
  {
    path: "/download",
    title: "Download Reco for Mac | Reco",
    description: "Download the Reco Mac app with your early access invite code.",
    render: () => <DownloadPage />,
  },
  {
    path: "/about",
    title: "About Reco · Open source, private, made in India",
    description: "Why we're building Reco: a private, open source AI agent that helps Indian consumers get what brands owe them.",
    jsonLd: (o) => [organization(o)],
    render: () => <AboutPage />,
  },
  { path: "/privacy", title: "Privacy Policy | Reco", description: "How Reco handles your data. Your cases stay on your Mac.", render: () => <Privacy /> },
  { path: "/terms", title: "Terms and Conditions | Reco", description: "The terms for using the Reco website and Mac app.", render: () => <Terms /> },
];

export const notFound: Route = {
  path: "/404",
  title: "Page not found | Reco",
  description: "This page doesn't exist.",
  render: () => <NotFound />,
  noindex: true,
};

const ROUTES = [home, useCasesIndex, ...useCaseRoutes, ...pages];
export const allRoutes = () => ROUTES.map((r) => r.path);
export { CATEGORIES };

export function resolveRoute(path: string): Route {
  const clean = path.length > 1 ? path.replace(/\/+$/, "") : path;
  return ROUTES.find((r) => r.path === clean) ?? notFound;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** Head tags for a prerendered page. */
export function headFor(route: Route, path: string, origin: string): string {
  const url = `${origin}${route === notFound ? "/" : route.path === "/" ? "/" : route.path}`;
  const image = `${origin}/og.png`;
  const tags = [
    `<title>${esc(route.title)}</title>`,
    `<meta name="description" content="${esc(route.description)}" />`,
    route.keywords?.length ? `<meta name="keywords" content="${esc(route.keywords.join(", "))}" />` : "",
    route.noindex ? `<meta name="robots" content="noindex" />` : `<link rel="canonical" href="${url}" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta property="og:title" content="${esc(route.title)}" />`,
    `<meta property="og:description" content="${esc(route.description)}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(route.title)}" />`,
    `<meta name="twitter:description" content="${esc(route.description)}" />`,
    `<meta name="twitter:image" content="${image}" />`,
  ];
  const ld = route.jsonLd?.(origin);
  if (ld?.length) {
    const json = JSON.stringify({ "@context": "https://schema.org", "@graph": ld }).replace(/</g, "\\u003c");
    tags.push(`<script type="application/ld+json">${json}</script>`);
  }
  void path;
  return tags.filter(Boolean).join("\n    ");
}
