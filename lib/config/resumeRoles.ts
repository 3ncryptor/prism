/** The kinds of job a resume can be for, and what people see. */
export const RESUME_ROLES = {
  SDE: "SDE",
  AI: "AI",
  DATA: "Data",
  PRODUCT: "Product",
  CONSULTING: "Consulting",
} as const;

export type ResumeRole = keyof typeof RESUME_ROLES;
