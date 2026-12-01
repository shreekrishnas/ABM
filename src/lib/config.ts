// Every threshold the pipeline uses. This replaces pipeline.yaml from the v1 spec.
// Change values here; stages and gates read nothing hard-coded.

export const CONFIG = {
  // Ideal customer profile, personas, triggers and messaging live in the seller
  // profile (src/lib/seller). This file only holds pipeline mechanics.

  fit: {
    floor: 40,
    tiers: { T1: 80, T2: 60 }, // fit >= 80 → T1, >= 60 → T2, else T3
    lostDealCooldownDays: 90,
    /** Customer likeness is scored only once this many won deals exist for the client. */
    winModelMin: 5,
  },

  priority: {
    // score = fit * fitWeight + (1 - confidence) * gapWeight + intent * intentWeight
    fitWeight: 0.6,
    gapWeight: 25,
    intentWeight: 0.15,
    high: 70,
    medium: 45,
  },

  freshnessDays: {
    email: 180,
    title: 120,
    company: 180,
    trigger: 90,
    negative: 90,
  },

  research: {
    maxQuestions: 10,
    // Questions come from the active seller profile (seller().researchQuestions).
    // Questions whose answer never changes a decision.
    neverChangesDecision: ["culture"],
  },

  // The investigation loop: how far the AI may follow evidence per company (cost and time ceilings).
  investigation: {
    byTier: {
      T1: { rounds: 4, questionsPerRound: 3 },
      T2: { rounds: 3, questionsPerRound: 3 },
      T3: { rounds: 2, questionsPerRound: 2 },
    } as Record<"T1" | "T2" | "T3", { rounds: number; questionsPerRound: number }>,
    /** Validator → repair → re-validate: at most this many validation rounds. */
    maxValidationRounds: 1,
    /** Questions a validator can send back for repair in one round. */
    maxRepairQuestions: 3,
  },

  readiness: {
    triggerWindowDays: 90,
    minVerifiedTriggers: 1,
    minUsableTriggers: 2,
    weakEvidenceWatchDays: 30,
    negativeWatchDays: 90,
    eligibleRoles: ["decision_maker", "champion"] as const,
  },

  guardrail: { maxAttempts: 3 },

  engagement: {
    points: {
      email_open: 2, // Apple Mail Privacy Protection makes opens unreliable
      email_click: 8,
      email_reply: 50,
      site_visit: 10,
      pricing_visit: 25,
      intent_surge: 20,
      job_change: 15,
      event_attended: 30,
      content_download: 15,
    },
    halfLifeDays: 14,
    stages: { AWARE: 10, ENGAGED: 35, MQA: 70 },
    // Anonymous / unattributed activity counts toward the account score at this weight.
    unattributedWeight: 0.5,
  },

  intent: {
    surgeThreshold: 60, // intent score that pulls a watched account back to research
  },

  sending: {
    perMailboxDailyCap: 40,
    globalDailyCap: 400,
    bounceBreakerPct: 2,
    bounceBreakerMinSends: 50,
  },

  handoff: {
    ackSlaHours: 24,
    retuneMinClosedDeals: 200,
  },

  watch: {
    notNowDays: 60,
    lostDealDays: 90,
  },

  budgetsUsd: { T1: 25, T2: 10, T3: 4 } as Record<"T1" | "T2" | "T3", number>,

  costsUsd: {
    paidLookup: 0.1,
    providerCheck: 0.02,
    mailboxVerify: 0.005,
    // GPT-4o mini through OpenRouter: about $0.15 per million tokens in, $0.60 out.
    llmCheap: 0.003,
    llmStrong: 0.005,
    /** One email written by the writer model (Claude Sonnet): a few thousand tokens in, a few hundred out. */
    llmWriter: 0.03,
    /** Brain synthesis (account brief, research plan) — a few thousand tokens on GPT-4o mini. */
    llmBrain: 0.005,
    /** Approximate cost of one web search per engine (paid tiers). */
    search: { exa: 0.01, tavily: 0.008, serp: 0.015, mock: 0 } as Record<string, number>,
    /** One tech-lookup provider call (BuiltWith domain lookup), estimated per call. */
    techLookup: 0.05,
    /** One licensed company-financials lookup (government filings data provider), estimated per call. */
    financialsLookup: 0.25,
  },

  /** Website visitors → Apollo prospects (Import › Via Apollo). */
  visitorProspects: {
    /** People looked up per company, in the seller's target roles. */
    perCompany: 2,
    /** Companies enriched per click (Apollo rate limits). */
    maxPerRun: 50,
    /** Match each person found (one Apollo credit each) for full name, email, LinkedIn, seniority, department and location. */
    revealContacts: true,
  },

  buyingGroup: {
    /** Stakeholder search: how many missing groups are searched per tier and how many people per group. T3 relies on the owning-function search only. */
    stakeholderSearch: { T1: { groups: 6, perGroup: 2 }, T2: { groups: 4, perGroup: 1 } } as Record<string, { groups: number; perGroup: number }>,
    /** Additional (less obvious) influencers proposed per company, for these tiers. */
    influencers: { tiers: ["T1", "T2"] as readonly string[], max: 4 },
    /** Both searches run at most once per this many days per company (unless asked from the company page). */
    refreshDays: 90,
  },

  profile: {
    /** Which parts of the company profile each tier gets researched (website technology detection is free and runs for all). */
    byTier: {
      T1: ["financials", "funding", "tech_stack", "board"],
      T2: ["financials", "funding", "tech_stack", "board"],
      T3: ["financials", "tech_stack"],
    } as Record<string, readonly string[]>,
    /** A part researched within this many days is not searched again (results are yearly; boards change slowly). */
    refreshDays: { financials: 120, funding: 90, tech_stack: 90, board: 180, website: 30, competitors: 120 } as Record<string, number>,
    /** Two web reports of the same year's revenue agree when within this share of each other. */
    agreeWithin: 0.02,
    /** Revenue per employee outside this range (USD) means the unit is probably misread: the figure is kept as probable with a warning. */
    revenuePerEmployeeUsd: { min: 2_000, max: 5_000_000 },
    /** Sites whose figures count as official (exchanges, regulators, registries) besides the company's own domain. */
    officialHosts: ["bseindia.com", "nseindia.com", "mca.gov.in", "sebi.gov.in", "sec.gov", "companieshouse.gov.uk", "londonstockexchange.com", "sgx.com", "asx.com.au", "hkexnews.hk", "annualreports.com"],
  },

  brain: {
    /** A question already searched for an account within this window is served from cache. */
    searchCacheDays: 7,
    /** Below this many examples a rate is not treated as a finding. */
    minSample: 10,
    /** Regenerate the "what works" summary when the latest is older than this (reviewer edits arrive daily). */
    insightEveryDays: 1,
    /** How many learnings are passed to the draft writer as style advice. */
    learningsInDrafts: 3,
  },

  // Buying-group coordination: who goes first, and how much one company receives.
  coordination: {
    /** Contact order by role: champion first, then the decision maker. */
    roleOrder: ["champion", "decision_maker"] as const,
    /** At most this many emails to one company per day (all people together). */
    maxEmailsPerAccountPerDay: 1,
    /** At most this many new people at one company start receiving email per 7 days. */
    maxNewPeoplePerWeek: 2,
    /** How long an objection pauses the rest of the company while a person reviews it. */
    objectionPauseDays: 14,
  },

  // Approval (autonomy level) lives in the seller pack: review_all | auto_t3 | auto_all.
  loops: {
    /** Writer → critic panel → rewriter: at most this many versions per email. */
    maxDraftVersions: 3,
    /** Targeted re-research passes per run before the account goes to the watch list. */
    maxReResearch: 1,
  },

  // Legal basis by company country. Confirm with counsel before going live.
  lawfulBasis: {
    US: "CAN-SPAM (opt-out)",
    CA: "CASL implied consent (business relevance)",
    GB: "PECR B2B corporate subscriber + UK GDPR legitimate interest",
    IN: "DPDP Act 2023 — legitimate use",
    AU: "Spam Act inferred consent (conspicuous publication)",
    SG: "PDPA business contact exemption",
    EU: "GDPR Art. 6(1)(f) legitimate interest — LIA on file",
    // GCC and SE Asia markets — B2B outreach bases to confirm with counsel.
    AE: "UAE PDPL (Federal Decree-Law 45/2021) — B2B legitimate business contact, opt-out honoured (confirm with counsel)",
    SA: "Saudi PDPL — B2B legitimate interest, opt-out honoured (confirm with counsel)",
    QA: "Qatar PDPPL (Law 13/2016) — B2B legitimate purpose, opt-out honoured (confirm with counsel)",
    BH: "Bahrain PDPL (Law 30/2018) — B2B legitimate interest (confirm with counsel)",
    OM: "Oman PDPL (Royal Decree 6/2022) — B2B legitimate interest (confirm with counsel)",
    MY: "Malaysia PDPA 2010 — business contact, opt-out honoured (confirm with counsel)",
    ID: "Indonesia PDP Law 27/2022 — legitimate interest (confirm with counsel)",
    PH: "Philippines Data Privacy Act 2012 — legitimate interest (confirm with counsel)",
  } as Record<string, string>,

  euCountries: ["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE", "IS", "LI", "NO"],

  // Domains treated as personal email providers (identity conflict for B2B).
  personalDomains: ["gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "icloud.com", "proton.me", "protonmail.com", "aol.com"],
} as const;

export type Config = typeof CONFIG;

export const STAGES = [
  { n: 1, id: "data_input", name: "Import", cat: "data" },
  { n: 2, id: "clean_normalize", name: "Tidy the data", cat: "data" },
  { n: 3, id: "fit_tier", name: "Fit and priority", cat: "data" },
  { n: 4, id: "identity", name: "Check who's who", cat: "data" },
  { n: 5, id: "research_plan", name: "Plan the research", cat: "research" },
  { n: 6, id: "account_research", name: "Research", cat: "research" },
  { n: 7, id: "account_twin", name: "Check the facts", cat: "research" },
  { n: 8, id: "buying_group", name: "Find the buyers", cat: "people" },
  { n: 9, id: "enrichment", name: "Find contact details", cat: "people" },
  { n: 10, id: "readiness", name: "Ready to email?", cat: "outreach" },
  { n: 11, id: "draft_review", name: "Write and approve", cat: "outreach" },
  { n: 12, id: "sequence_send", name: "Send and track", cat: "engagement" },
  { n: 13, id: "handoff", name: "Hand to sales", cat: "engagement" },
] as const;

export type StageCat = (typeof STAGES)[number]["cat"];
