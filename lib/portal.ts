import type { Claim, Decision } from "./types";
import type { DocumentRecord } from "./document";

export type Role = "claimant" | "reviewer" | "admin";
export type Member = { id: string; display_name: string; email: string; role: Role };
export type Portal = {
  me: Member;
  organization: string;
  revision: number;
  invite?: string;
  categories: string[];
  members: Member[];
  claims: Claim[];
  entries: Decision[];
  analysis: boolean;
};
export type SessionState = { state: "guest" | "onboard" } | { state: "ready"; portal: Portal };
export type Draft = {
  id?: string;
  merchant: string;
  description: string;
  category: string;
  expenseDate: string;
  claimed: number | null;
  documents: DocumentRecord[];
  response: string;
};
export type Send = <T>(command: string, payload?: object) => Promise<T>;
