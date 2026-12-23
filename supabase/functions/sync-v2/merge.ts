// Pure write-merge rules for sync-v2. No Deno/Supabase imports so it can be unit-tested.
// NOTE: index.ts contains an identical copy of these rules (the deploy tool takes one file).
// Keep both in sync; tests/sync-v2-merge.test.ts checks this file.

// deno-lint-ignore no-explicit-any
export type Doc = Record<string, any>;

const arr = (v: unknown): Doc[] => (Array.isArray(v) ? (v as Doc[]) : []);

/** Fields a member may change on their own member record. */
export const MEMBER_EDITABLE_FIELDS = ['phone', 'nationalId', 'fatherName', 'fullName', 'profileCompletedAt'] as const;

/** Staff (manager/accountant): client document wins, but accounts (password hashes) stay as on the server. */
export function mergeForStaff(server: Doc, client: Doc): Doc {
  return { ...client, accounts: server.accounts ?? [] };
}

/**
 * Member: may only change their own member-record profile fields, add new payments,
 * new loan requests, and new messages they sent. Everything else is kept exactly as on the server.
 */
export function mergeForMember(server: Doc, client: Doc, memberCode: string): Doc | null {
  const code = memberCode.toUpperCase();
  const serverMembers = arr(server.members);
  const me = serverMembers.find((m) => String(m.username ?? '').toUpperCase() === code);
  if (!me) return null;

  const clientMe = arr(client.members).find((m) => m.id === me.id);
  const members = serverMembers.map((m) => {
    if (m.id !== me.id || !clientMe) return m;
    const next = { ...m };
    for (const f of MEMBER_EDITABLE_FIELDS) if (f in clientMe) next[f] = clientMe[f];
    return next;
  });

  const serverPayments = arr(server.payments);
  const serverPaymentIds = new Set(serverPayments.map((p) => p.id));
  const ownServerPayments = serverPayments.filter((p) => p.memberId === me.id);
  // A member cannot approve their own payment: new rows always wait for the accountant.
  const newOwnPayments = arr(client.payments)
    .filter((p) => p.memberId === me.id && !serverPaymentIds.has(p.id))
    .map((p) => ({ ...p, review: 'pending', bankMatched: false }));
  const payments = [
    ...serverPayments.filter((p) => p.memberId !== me.id),
    ...ownServerPayments,
    ...newOwnPayments,
  ];

  const serverMessages = arr(server.messages);
  const serverMessageIds = new Set(serverMessages.map((m) => m.id));
  const newOwnMessages = arr(client.messages).filter(
    (m) => m.fromMemberId === me.id && !serverMessageIds.has(m.id),
  );
  const messages = [...serverMessages, ...newOwnMessages];

  // Loan requests: a member may only add their own, always waiting for a decision.
  const serverRequests = arr(server.loanRequests);
  const serverRequestIds = new Set(serverRequests.map((r) => r.id));
  const newOwnRequests = arr(client.loanRequests)
    .filter((r) => r.memberId === me.id && !serverRequestIds.has(r.id))
    .map((r) => ({ ...r, status: 'pending', reason: null }));
  const loanRequests = [...newOwnRequests, ...serverRequests];

  return { ...server, members, payments, messages, loanRequests };
}
