import { describe, expect, it } from "vitest";
import { replyPlan } from "@/lib/email/apollo-actions";

describe("Apollo reply rules", () => {
  const plan = (cls: string | null) => replyPlan(cls, "Asha Mehta", "Sahyadri", "step 1");

  it("hands off and asks for a reply within a day when they want to meet or ask a question", () => {
    for (const c of ["willing_to_meet", "follow_up_question"]) {
      const p = plan(c);
      expect(p.handoff).toBe(true);
      expect(p.suppress).toBe(false);
      expect(p.task?.dueInDays).toBe(1);
    }
    expect(plan("willing_to_meet").task?.title).toBe("Book a meeting with Asha Mehta (Sahyadri)");
  });

  it("asks the owner to find the right person after a referral or 'not the right person'", () => {
    expect(plan("person_referral").task?.title).toContain("referred");
    expect(plan("already_left_company_or_not_right_person").task?.title).toBe("Find the right contact at Sahyadri");
    expect(plan("person_referral").handoff).toBe(false);
  });

  it("sets a reminder a week out for out of office", () => {
    expect(plan("out_of_office").task?.dueInDays).toBe(7);
  });

  it("suppresses on unsubscribe and does nothing more for not interested", () => {
    expect(plan("unsubscribe")).toEqual({ handoff: false, suppress: true, task: null });
    expect(plan("not_interested")).toEqual({ handoff: false, suppress: false, task: null });
  });

  it("asks someone to read a reply Apollo has not classified", () => {
    const p = plan(null);
    expect(p.handoff).toBe(false);
    expect(p.task?.title).toBe("Read Asha Mehta's reply (Sahyadri)");
  });
});
