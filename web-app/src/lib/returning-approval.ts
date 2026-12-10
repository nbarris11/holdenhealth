import "server-only";
import { classAgreementOnFile } from "./class-agreement";
import { canAutoApproveReturning } from "./class-onboarding";
import { sendTransactionalEmail } from "./email";
import { createAdminClient } from "./supabase/admin";

// Approves a returning member as soon as everything Kelsey needs is in place:
// a "nothing changed" check-in, an approved payment and a class agreement on file.
// Safe to call any time; it does nothing unless every condition holds. Returns true when it approved.
export async function autoApproveReturningMember(enrollmentId: string) {
  const db = createAdminClient();
  const { data: enrollment, error: enrollmentError } = await db.from("enrollments")
    .select("id,member_id,status,risk_agreement_required,sessions(name)").eq("id", enrollmentId).maybeSingle();
  if (enrollmentError || !enrollment) return false;
  const [intake, payment, agreement] = await Promise.all([
    db.from("member_intakes").select("reviewed_at,responses").eq("enrollment_id", enrollmentId).maybeSingle(),
    db.from("payment_records").select("status").eq("enrollment_id", enrollmentId).maybeSingle(),
    classAgreementOnFile(db, enrollment.member_id, "id"),
  ]);
  if (intake.error || payment.error || agreement.error) return false;
  if (!canAutoApproveReturning({
    status: enrollment.status,
    intake: intake.data,
    paymentStatus: payment.data?.status,
    agreementRequired: enrollment.risk_agreement_required,
    agreementOnFile: Boolean(agreement.data),
  })) return false;

  const { data: activated, error: activateError } = await db.from("enrollments").update({ status: "active" })
    .eq("id", enrollmentId).eq("status", "invited").select("id").maybeSingle();
  if (activateError || !activated) return false;
  const { error: reviewError } = await db.from("member_intakes").update({ reviewed_at: new Date().toISOString() })
    .eq("enrollment_id", enrollmentId).is("reviewed_at", null);
  if (reviewError) {
    await db.from("enrollments").update({ status: "invited" }).eq("id", enrollmentId);
    return false;
  }
  await db.from("audit_events").insert({
    actor_id: null,
    action: "returning_member_auto_approved",
    entity_type: "enrollment",
    entity_id: enrollmentId,
    details: { member_id: enrollment.member_id, payment_status: payment.data?.status },
  });

  const [{ data: profile }, { data: contact }] = await Promise.all([
    db.from("profiles").select("full_name").eq("id", enrollment.member_id).maybeSingle(),
    db.from("member_contacts").select("email").eq("user_id", enrollment.member_id).maybeSingle(),
  ]);
  const sessionName = (enrollment.sessions as unknown as { name: string } | null)?.name ?? "your new session";
  if (contact?.email) await sendTransactionalEmail(contact.email, "You’re all set for your new session", {
    firstName: profile?.full_name?.trim().split(/\s+/)[0] || "there",
    preheader: `Welcome back. You’re ready for ${sessionName}.`,
    heading: "Welcome back. You’re all set.",
    body: `Your check-in and payment are confirmed, and your place in ${sessionName} is active.\n\nOpen your portal anytime to save your class spots, track your habits, and message Kelsey.`,
    ctaLabel: "Open my member portal",
    ctaUrl: "https://portal.holden.health/portal",
  }, { idempotencyKey: `intake-approved-member-${enrollmentId}` });
  return true;
}
