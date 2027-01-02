// "Help me navigate": a short guide at the top of the page a Get started step opens.
// Shown only when the page was opened from Get started (?gs=<step>).
import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";

const GUIDES: Record<string, { step: number; title: string; text: string }> = {
  brain: { step: 1, title: "Account Brain", text: "Work through the sections: the list shows what is still needed. Fill or Suggest drafts a section from the website and any uploaded files; check it, then save. Research starts once every required part is done. If it is already complete, change any section here and save." },
  companies: { step: 2, title: "Add companies", text: "Pick the way that fits: Upload a list for a spreadsheet of names or websites, Describe companies to find them from a plain description, or Website visitors to add companies already looking at you. Research starts on its own once they are in." },
  add: { step: 2, title: "Add one company", text: "Use Add company at the top right to add a single company by name and website. Research starts on its own." },
  research: { step: 3, title: "Researched companies", text: "These companies are researched. Open one to see its fit score, why now, the score out of 100 and the people found. Sort by priority to see the best first." },
  email: { step: 4, title: "Approvals", text: "Emails waiting for review are here, best first. Open one, check the facts it cites, then approve, edit or reject it. Approving is the first contact with a real person." },
};

export function GetStartedGuide({ step }: { step?: string | null }) {
  const g = step ? GUIDES[step] : undefined;
  if (!g) return null;
  return (
    <aside className="gs7-guide" aria-label="Get started guide">
      <Compass size={18} aria-hidden className="gs7-guide-i" />
      <div>
        <p className="gs7-kick">Get started · Step {g.step} of 4 · {g.title}</p>
        <p>{g.text}</p>
      </div>
      <Link href="/?gs=open#get-started" className="gs7-link"><ArrowLeft size={14} aria-hidden /> Back to Get started</Link>
    </aside>
  );
}
