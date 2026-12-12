"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { notifyMemberOfWorkoutNote } from "@/lib/habit-note-notify";
import { verifySession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isUuid, type FormResult } from "@/lib/challenge";
import { cleanCommentBody } from "@/lib/habit-comments";

// Who may comment (coach) or reply (member) is enforced by RLS on workout_log_comments.
export async function addWorkoutComment(form: FormData): Promise<FormResult> {
  await verifySession();
  const logId = String(form.get("logId") ?? "");
  const body = cleanCommentBody(form.get("body"));
  if (!body) return { error: "Write a comment up to 1,000 characters." };
  if (!isUuid(logId)) return { error: "That workout check-in could not be found. Reload and try again." };
  const { data: saved, error } = await (await createClient()).from("workout_log_comments").insert({ log_id: logId, body }).select("id").single();
  if (error || !saved) return { error: "Your comment could not be saved. Please try again." };
  after(() => notifyMemberOfWorkoutNote(saved.id).catch(() => undefined));
  for (const path of ["/portal/training", "/admin/training"]) revalidatePath(path, "layout");
  return { success: "Comment saved." };
}

export async function markWorkoutCommentsRead(logIds: string[]) {
  await verifySession();
  const ids = logIds.filter(isUuid).slice(0, 100);
  if (ids.length) await (await createClient()).rpc("mark_workout_comments_read", { p_log_ids: ids });
}
