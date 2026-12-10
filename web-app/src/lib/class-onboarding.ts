// Kelsey's rules for returning class members (Dec 10, 2026):
// - Returning members only answer "has anything changed?"; no new intake.
// - One signed class agreement covers every later session.
// - Once Kelsey approves the payment, a returning member with nothing changed is approved automatically.
// A reported change, or a brand-new member's full intake, still waits for Kelsey's review.

export function paymentConfirmed(status: string | null | undefined) {
  return status === "paid" || status === "waived" || status === "credited";
}

export function returningCheckInClear(responses: unknown) {
  const renewal = (responses as { renewal?: { healthDetailsChanged?: unknown } } | null)?.renewal;
  return renewal?.healthDetailsChanged === false;
}

export function canAutoApproveReturning(input: {
  status: string | null | undefined;
  intake: { reviewed_at: string | null; responses: unknown } | null;
  paymentStatus: string | null | undefined;
  agreementRequired: boolean;
  agreementOnFile: boolean;
}) {
  return input.status === "invited"
    && Boolean(input.intake) && !input.intake!.reviewed_at && returningCheckInClear(input.intake!.responses)
    && paymentConfirmed(input.paymentStatus)
    && (!input.agreementRequired || input.agreementOnFile);
}
