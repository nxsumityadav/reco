import {
  GoogleIcon,
  InstagramIcon,
  Linkedin01Icon,
  Mail01Icon,
  NewTwitterIcon,
  RedditIcon,
  WhatsappIcon,
} from "@hugeicons/core-free-icons";
import type { IconData } from "@/components/icon";

export type AppCategory = "Email" | "Social" | "Messaging" | "Consumer";

export interface AppConnector {
  id: string;
  name: string;
  icon: IconData;
  category: AppCategory;
  description: string;
  scopes: string[];
  /** Composio toolkit slug; absent = not available through Composio. */
  toolkit?: string;
  status?: "available" | "soon";
}

// App connectors are provided through Composio; Reco never stores the OAuth tokens.
export const appConnectors: AppConnector[] = [
  {
    id: "gmail",
    toolkit: "gmail",
    name: "Gmail",
    icon: GoogleIcon,
    category: "Email",
    description: "Find order emails and invoices, write to brands, track their replies.",
    scopes: ["Read email", "Send email"],
  },
  {
    id: "outlook",
    toolkit: "outlook",
    name: "Outlook",
    icon: Mail01Icon,
    category: "Email",
    description: "The same as Gmail, for Outlook and Hotmail accounts.",
    scopes: ["Read email", "Send email"],
  },
  {
    id: "x",
    toolkit: "twitter",
    name: "X",
    icon: NewTwitterIcon,
    category: "Social",
    description: "Post publicly and tag the brand. Brands often reply fastest here.",
    scopes: ["Post", "Read replies"],
    status: "soon",
  },
  {
    id: "linkedin",
    toolkit: "linkedin",
    name: "LinkedIn",
    icon: Linkedin01Icon,
    category: "Social",
    description: "Escalation posts for brands that care about their professional image.",
    scopes: ["Post"],
  },
  {
    id: "reddit",
    toolkit: "reddit",
    name: "Reddit",
    icon: RedditIcon,
    category: "Social",
    description: "Posts in consumer communities such as r/LegalAdviceIndia.",
    scopes: ["Post", "Comment"],
  },
  {
    id: "instagram",
    name: "Instagram",
    icon: InstagramIcon,
    category: "Social",
    description: "Message brands' official accounts.",
    scopes: ["Messages"],
    status: "soon",
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    icon: WhatsappIcon,
    category: "Messaging",
    description: "Chat with brand support numbers on WhatsApp Business.",
    scopes: ["Messages"],
    status: "soon",
  },
];


export interface KeyedService {
  id: string; // must match the Rust allowlist in src-tauri/src/lib.rs
  name: string;
  description: string;
  site: string;
  tags: string[];
  builtIn?: boolean;
}

// Cloud browsers the agent can drive. One isolated session per task.
export const browserProviders: KeyedService[] = [
  { id: "chrome", name: "Chrome on this Mac", description: "A real Chrome window. You can watch and take over.", site: "agent-browser", tags: ["Default", "Free"], builtIn: true },
  { id: "browserbase", name: "Browserbase", description: "Cloud browsers, for when your Mac is asleep.", site: "browserbase.com", tags: ["Cloud"] },
  { id: "steel", name: "Steel", description: "Open-source cloud browsers.", site: "steel.dev", tags: ["Cloud"] },
];

// Web search and page reading, for finding grievance officers, policies and contacts.
export const searchProviders: KeyedService[] = [
  { id: "tinyfish", name: "TinyFish", description: "Free key · 12,000 searches a day.", site: "tinyfish.ai", tags: ["Recommended"] },
  { id: "firecrawl", name: "Firecrawl", description: "Free key · 1,000 credits. Also reads pages.", site: "firecrawl.dev", tags: ["Free key"] },
  { id: "tavily", name: "Tavily", description: "Search built for agents.", site: "tavily.com", tags: ["Search"] },
  { id: "exa", name: "Exa", description: "Neural search with page contents.", site: "exa.ai", tags: ["Search"] },
  { id: "brave", name: "Brave Search", description: "Independent web index.", site: "brave.com/search/api", tags: ["Search"] },
];
