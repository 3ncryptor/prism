/** Branches of study that a rule can name. The short names are the same in ai/prism/documents/branches.py. */
export const BRANCHES = {
  CSE: "Computer Science (CSE)",
  IT: "Information Technology (IT)",
  ECE: "Electronics and Communication (ECE)",
  EEE: "Electrical and Electronics (EEE)",
  EE: "Electrical (EE)",
  ME: "Mechanical (ME)",
  CE: "Civil (CE)",
  CHE: "Chemical (CHE)",
} as const;

export type Branch = keyof typeof BRANCHES;

export const branchLabel = (branch: string): string => (Object.hasOwn(BRANCHES, branch) ? BRANCHES[branch as keyof typeof BRANCHES] : branch);
