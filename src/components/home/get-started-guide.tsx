// A short guide at the top of a page opened from a Get started action (?gs=<key>): "Add one company"
// opens Companies with where to find Add company. The steps themselves are explained by the
// walkthrough's pop-ups (components/tour), not here.
import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";

const GUIDES: Record<string, { step: number; title: string; text: string }> = {
  add: { step: 2, title: "Add one company", text: "Use Add company at the top right to add a single company by name and website. Research starts on its own." },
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
