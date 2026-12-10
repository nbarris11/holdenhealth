import type { SupabaseClient } from "@supabase/supabase-js";

// One signed group class Assumption of Risk covers every later session (Kelsey, Dec 10, 2026).
// Returns the member's most recent class agreement, whichever enrollment it was signed for.
export function classAgreementOnFile<T = { id: string; signed_at: string; enrollment_id: string | null }>(db: SupabaseClient, memberId: string, columns = "id,signed_at,enrollment_id") {
  return db.from("risk_agreements").select(columns)
    .eq("member_id", memberId)
    .eq("context", "group_class")
    .order("signed_at", { ascending: false })
    .limit(1)
    .maybeSingle<T>();
}
