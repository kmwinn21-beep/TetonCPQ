/** "Request a proposal": what a request holds (shared by the server and the browser). */
export const PRODUCTS = { rm: 'Teton Resident Monitoring', ecall: 'Teton Nurse / E-Call' } as const;
export type ProductKey = keyof typeof PRODUCTS;
export const PRICING = { monthly: 'Monthly Subscription', purchase: 'Purchase / Upfront', both: 'Compare Both' } as const;
export type PricingKey = keyof typeof PRICING;
export const CARE = ['al', 'mc', 'snf', 'il'] as const;
export type Care = (typeof CARE)[number];
export type Beds = Record<Care, number>;

export interface RequestFile {
  id: number;
  name: string;
  size: number;
}
export interface RequestCommunity {
  /** The deal's community it started from (null: a new one they added). */
  id: string | null;
  name: string;
  place: string;
  beds: Beds;
  /** Started from the deal and they changed it. */
  changed: boolean;
  files: RequestFile[];
}
export interface ProposalPayload {
  products: ProductKey[];
  nurseCall: string | null;
  communities: RequestCommunity[];
  pricing: PricingKey | null;
  copies: Array<{ name: string; title: string; email: string }>;
  note: string | null;
}
export interface ProposalRequestInfo {
  id: number;
  email: string;
  /** Their name, else their email. */
  who: string;
  createdAt: string;
  payload: ProposalPayload;
  sentAt: string | null;
  sentByName: string | null;
  snoozedUntil: string | null;
}


export interface DealProposalRequest {
  open: ProposalRequestInfo | null;
  /** Others who asked while it was waiting. */
  others: string[];
  waitingDays: number;
  late: boolean;
  snoozedUntil: string | null;
  lastSent: ProposalRequestInfo | null;
}

