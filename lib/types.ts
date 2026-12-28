export type Receipt = {
  number: string | null;
  date: string | null;
  items: readonly { name: string; price: number }[];
  tax?: number;
  total: number | null;
};

export type Claim = {
  organizationId?: string;
  owner?: string;
  documents?: import("./document.ts").DocumentRecord[];
  status?: ReviewStatus;
  version?: number;
  id: string;
  volunteer: string;
  category: string;
  merchant: string;
  description: string;
  claimed: number | null;
  expenseDate: string | null;
  submitted: string;
  receipt: Receipt | null;
};

export type ValidationStatus =
  "Clean" | "Possible Duplicate" | "Missing Information" | "Amount Mismatch" | "Missing Receipt";
export type Check = {
  name: string;
  result: string;
  severity: "Pass" | "Warning" | "Critical" | "Unverified";
  explanation: string;
  action: string;
};
export type Validation = {
  evidence: { id: string; reason: string; strength: "Strong" | "Moderate"; fields: string[] }[];
  status: ValidationStatus;
  checks: Check[];
  matches: string[];
  difference: number | null;
};

export type ReviewAction =
  | "Approve Claim"
  | "Request Information"
  | "Reject Claim"
  | "Confirm Duplicate"
  | "Not a Duplicate"
  | "Reviewer note";
export type ReviewStatus =
  "Needs Review" | "Approved" | "Information Requested" | "Rejected" | "Confirmed Duplicate";
export type Decision = {
  id: string;
  claimId: string;
  action: ReviewAction | "Submitted" | "Resubmitted" | "Reviewer note";
  version?: number;
  matchVersion?: number;
  reviewer: string;
  timestamp: string;
  note: string;
  matchId?: string;
};
