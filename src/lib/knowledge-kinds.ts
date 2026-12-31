// Knowledge base document types and their labels. Plain data, so both the server page and the
// client forms can read it (a server page cannot read values exported from a "use client" file).
export const KIND_LABEL: Record<string, string> = {
  playbook: "Playbook", persona: "Persona", objection: "Objection", example: "Example message", market_fact: "Market fact", norm: "Market norm",
  research: "Research", case_study: "Case study", product: "Product / use case", competitor: "Competitor", document: "Document",
};
