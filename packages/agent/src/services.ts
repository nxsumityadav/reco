/**
 * Ports to the outside world. The graph only talks to these interfaces, so the same agent runs
 * against Supabase in staging/production and against in-memory fakes in tests.
 */

export interface MemoryFile {
  path: string;
  content: string;
}

export interface CaseRecord {
  id: string;
  userId: string;
  title: string;
  brand: string;
  kind: string;
  status: string;
  stage: number;
  orderRef?: string;
  allowedRecipients: string[];
  allowedDomains: string[];
  /** The approved plan with each step's status, so every run picks up where the last left off. */
  activePlan?: string;
}

export interface CaseFileText {
  id: string;
  name: string;
  origin: "you" | "reco";
  text: string;
  /** Absolute path on disk, for uploading into forms. */
  path?: string;
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface BrowserSession {
  open(url: string): Promise<string>; //               returns an accessibility snapshot
  snapshot(): Promise<string>;
  fill(ref: string, value: string): Promise<string>;
  click(ref: string): Promise<string>;
  upload(ref: string, path: string): Promise<string>;
  /** Live-view URL the desktop app can embed, when the provider supports it. */
  liveUrl(): string | null;
  close(): Promise<void>;
}

export interface Services {
  brands: {
    list(): Promise<import("./brands").BrandRecord[]>;
    update(name: string, field: import("./brands").BrandField, contact: import("./brands").BrandContact): Promise<void>;
  };
  /** Messages the user sent while this run was working; the agent reads them at its next step. */
  inbox?: {
    take(caseId: string): Promise<string[]>;
  };
  /** Record what each model call used, for daily allowances. */
  usage?: {
    record(caseId: string, usage: { input: number; cached: number; output: number }): Promise<void>;
  };
  memory: {
    list(userId: string): Promise<MemoryFile[]>;
    write(userId: string, path: string, content: string, by: "agent" | "user"): Promise<void>;
    /** Delete one memory file. MEMORY.md (the index) can't be deleted, only rewritten. */
    remove?(userId: string, path: string): Promise<void>;
  };
  cases: {
    get(caseId: string): Promise<CaseRecord>;
    pastSummaries(userId: string, excludeCaseId: string): Promise<string>;
    /** Brief built from the timeline: what the user said, what happened so far. */
    brief(caseId: string): Promise<string>;
    sentToday(caseId: string): Promise<number>;
  };
  files: {
    list(caseId: string): Promise<CaseFileText[]>;
  };
  artifacts: {
    create(caseId: string, a: { name: string; kind: string; content: string }): Promise<{ id: string }>;
  };
  events: {
    /** Append-only audit log. Called before and after every side effect. */
    log(caseId: string, kind: string, body: Record<string, unknown>): Promise<void>;
  };
  search: {
    query(q: string): Promise<SearchResult[]>;
  } | null;
  /** Fetches a public page or PDF as text (judgments, statutes). Read-only, no cookies. */
  reader?: {
    read(url: string): Promise<{ title: string; text: string }>;
  };
  browser: {
    start(caseId: string): Promise<BrowserSession>;
  } | null;
  settings: {
    get(userId: string): Promise<{
      userName: string;
      mode: "ask" | "auto_private" | "auto";
      paused: boolean;
      memoryAuto: boolean;
      publicPosts?: boolean;
    }>;
  };
}
