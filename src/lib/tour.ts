// The Get started walkthrough: for each of the four steps, where it lives in the menu and what its
// page is for, worded for an account that is being set up or one that already is. Pure: no
// database and no browser, so it is unit-tested. Where a person is in the walkthrough is kept in
// their browser (components/tour); whether they have seen the welcome is in User.prefs.gs.

import { GS_KEYS, type GsKey } from "@/lib/gs-keys";

export type TourStage =
  /** The menu route to the step's page glows. */
  | "menu"
  /** On the step's page: its pop-up is open. */
  | "page"
  /** Pop-up closed to work on the page; a small bar offers the next step. */
  | "paused"
  /** The last pop-up: that's everything. */
  | "end";

/** What the walkthrough knows about the account, taken from the Get started card when it starts. */
export type TourFacts = {
  name: string;
  done: Record<GsKey, boolean>;
  companies: number;
  researched: number;
  approved: number;
  waiting: number;
};

export type TourState = TourFacts & { v: 1; client: string; at: GsKey; stage: TourStage };

/** One piece of a menu route: a module that opens a pop-up (by key) or a page (by address). */
export type TourCrumb = { section?: string; href?: string; label: string };

/** Each step's page and its place in the menu. */
/** The intro video (about five minutes): what ABM is, then the Account Brain, adding companies and the rest. */
export const INTRO_VIDEO_URL = "https://drive.google.com/file/d/10lZgusCzeFfdIKp11Y1E5DkVvDFdQe76/view?usp=sharing";

export const STOPS: Record<GsKey, { n: number; title: string; href: string }> = {
  brain: { n: 1, title: "Account Brain", href: "/brain" },
  companies: { n: 2, title: "Companies", href: "/import" },
  research: { n: 3, title: "Research", href: "/accounts" },
  email: { n: 4, title: "First email", href: "/review" },
};

/**
 * What glows while a step is at "menu": a module (opens its pop-up, where `item` glows next) or a
 * page in the rail. Approvals sits in the wide menu; in the narrow one it is under Engage.
 */
export function menuTarget(key: GsKey, wide: boolean): { section?: string; item: string; tag: string } {
  switch (key) {
    case "brain": return { section: "admin", item: "/brain", tag: "The Account Brain is in here" };
    case "companies": return { section: "prospecting", item: "/import", tag: "Add companies from here" };
    case "research": return { item: "/accounts", tag: "Your researched companies are here" };
    case "email": return wide ? { item: "/review", tag: "Emails wait for approval here" } : { section: "engage", item: "/review", tag: "Approvals is in here" };
  }
}

/** The route as the menu shows it, for "Where it is" in a pop-up. The narrow menu says Discover for Prospecting. */
export function menuPath(key: GsKey, wide: boolean): TourCrumb[] {
  switch (key) {
    case "brain": return [{ section: "admin", label: "Admin" }, { href: "/brain", label: "Account Brain" }];
    case "companies": return [{ section: "prospecting", label: wide ? "Prospecting" : "Discover" }, { href: "/import", label: "All ways in" }];
    case "research": return [{ href: "/accounts", label: "Companies" }];
    case "email": return wide ? [{ href: "/review", label: "Approvals" }] : [{ section: "engage", label: "Engage" }, { href: "/review", label: "Approvals" }];
  }
}

export const nextStop = (key: GsKey): GsKey | null => GS_KEYS[GS_KEYS.indexOf(key) + 1] ?? null;

/** Where the welcome's "Show me" starts: the first step not done yet, or the Brain when all are. */
export const firstStop = (done: Record<GsKey, boolean>): GsKey => GS_KEYS.find((k) => !done[k]) ?? "brain";

export const allDone = (f: Pick<TourFacts, "done">) => GS_KEYS.every((k) => f.done[k]);

const num = (n: number) => n.toLocaleString("en-GB");
const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;
const list = (parts: string[]) => (parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);

const FIRST_LINE: Record<GsKey, (name: string) => string> = {
  brain: (name) => `First, the Account Brain: it tells the app what ${name} sells and who it targets.`,
  companies: () => "Next, add the companies you want to reach.",
  research: () => "Next, see what research found on your companies.",
  email: () => "Last, approve the first email.",
};

/** The welcome pop-up, opened once per person (any account) on Home. */
export function welcomeCopy(f: TourFacts): { title: string; lead: string; first: string; start: GsKey } {
  const start = firstStop(f.done);
  if (allDone(f)) {
    const parts = ["the Account Brain is filled in", `${plural(f.companies, "company is", "companies are")} added`];
    if (f.researched) parts.push(`${num(f.researched)} researched`);
    if (f.waiting) parts.push(`${plural(f.waiting, "email waits", "emails wait")} for approval`);
    return { title: `Welcome to ${f.name}`, lead: `Everything is already set up: ${list(parts)}. Here's a one-minute tour of where things are.`, first: "First stop: the Account Brain.", start };
  }
  return {
    title: "Welcome to ABM Intelligence",
    lead: `This is where ${f.name} finds the companies worth reaching, researches each one and drafts emails for you to approve. Setup takes four steps:`,
    first: FIRST_LINE[start](f.name),
    start,
  };
}

/** The pop-up on a step's page: what the page is, what to do there, and the way on. */
export function pageCopy(key: GsKey, f: TourFacts): { title: string; paras: string[]; stay: string; next: string } {
  const done = f.done[key];
  switch (key) {
    case "brain":
      return {
        title: "This is the Account Brain",
        paras: [
          `Everything the app knows about ${f.name}: what it sells, where it wins (industries, countries, company size), the people to reach, proof points and competitors. Research uses it to choose and score companies; emails use it for what to say.`,
          done
            ? "It's already filled in. Change any section here and save."
            : "What to do: work down the sections marked as needed. Fill or Suggest drafts a section from the website for you to check. Research starts once every required part is done.",
        ],
        stay: done ? "Look around" : "Start filling it in",
        next: "Next: Companies",
      };
    case "companies":
      return {
        title: "This is where companies come in",
        paras: [
          "Pick the way that fits: Upload CSV for a spreadsheet of names or websites, Describe companies to find them from a plain description, or Website visitors for companies already looking at you.",
          done ? `${plural(f.companies, "company has", "companies have")} been added so far. Add more any time, the same ways.` : "Research starts on its own once they're in.",
        ],
        stay: done ? "Look around" : "Add companies",
        next: "Next: Research",
      };
    case "research":
      return {
        title: "This is where research shows up",
        paras: [
          done
            ? `${plural(f.researched, "company is", "companies are")} researched. Open one to see its fit score, why now, the score out of 100 and the people found.`
            : "Every company you add is listed here. Once one is researched, open it to see its fit score, why now, the score out of 100 and the people to contact.",
        ],
        stay: "Look around",
        next: "Next: First email",
      };
    case "email":
      return {
        title: "This is Approvals",
        paras: [
          "Emails are drafted for the people found in research and wait here until someone approves them. Read each one, then approve, edit or reject it.",
          ...(done
            ? [`${plural(f.approved, "email", "emails")} approved so far${f.waiting ? `; ${plural(f.waiting, "more is", "more are")} waiting` : ""}.`]
            : f.waiting ? [`${plural(f.waiting, "email is", "emails are")} waiting now.`] : []),
        ],
        stay: "Look around",
        next: "Finish",
      };
  }
}

/** The last pop-up. */
export function endCopy(f: TourFacts): { title: string; text: string } {
  return {
    title: "That's everything",
    text: allDone(f)
      ? "You've seen where everything lives. Help me navigate on the Get started card brings this back any time."
      : "Each step ticks on the Get started card once it's done. Help me navigate on any step brings this back.",
  };
}

/** A stored walkthrough, checked: anything malformed reads as no walkthrough. */
export function readTour(raw: string | null): TourState | null {
  if (!raw) return null;
  try {
    const t = JSON.parse(raw) as Partial<TourState>;
    const stages: TourStage[] = ["menu", "page", "paused", "end"];
    if (t?.v !== 1 || typeof t.client !== "string" || !GS_KEYS.includes(t.at as GsKey) || !stages.includes(t.stage as TourStage)) return null;
    if (typeof t.name !== "string" || !t.done || typeof t.done !== "object") return null;
    const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : 0);
    return {
      v: 1, client: t.client, at: t.at as GsKey, stage: t.stage as TourStage, name: t.name,
      done: Object.fromEntries(GS_KEYS.map((k) => [k, Boolean((t.done as Record<string, unknown>)[k])])) as Record<GsKey, boolean>,
      companies: n(t.companies), researched: n(t.researched), approved: n(t.approved), waiting: n(t.waiting),
    };
  } catch {
    return null;
  }
}
