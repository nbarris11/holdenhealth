"use client";

import { useEffect, useState, useSyncExternalStore, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { WorkoutComment } from "@/lib/workout-comments";
import { addWorkoutComment, markWorkoutCommentsRead } from "@/app/portal/workouts/comment-actions";
import "@/app/portal/habits/habit-comments.css";

type Viewer = "member" | "coach";
const noSubscribe = () => () => {};

// Marks Kelsey's notes as read once they are on the member's screen.
export function MarkWorkoutNotesRead({ logIds }: { logIds: string[] }) {
  const router = useRouter();
  const unread = logIds.join(",");
  // The notes arrive after the page does, so the browser misses the notification link's #anchor.
  useEffect(() => {
    if (window.location.hash === "#workout-notes") document.getElementById("workout-notes")?.scrollIntoView();
  }, []);
  useEffect(() => {
    if (!unread) return;
    void markWorkoutCommentsRead(unread.split(",")).then(() => router.refresh()).catch(() => undefined);
  }, [unread, router]);
  return null;
}

// The thread under one workout check-in. Kelsey can start one; the member can only reply.
export default function WorkoutLogComments({ logId, title, thread, ownerId, viewer, readOnly = false }: {
  logId: string; title: string; thread: WorkoutComment[]; ownerId: string; viewer: Viewer; readOnly?: boolean;
}) {
  const router = useRouter();
  const [composing, setComposing] = useState(false);
  const ready = useSyncExternalStore(noSubscribe, () => true, () => false);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const author = (c: WorkoutComment) => c.author_id === ownerId ? (viewer === "member" ? "You" : "Client") : (viewer === "coach" ? "You" : "Kelsey");
  // Send stays off until the page can handle it, so an early tap never reloads and loses the text.
  // Not a form action, so the typed text stays put if saving fails.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget, data = new FormData(form);
    setMessage("");
    startTransition(async () => {
      try {
        const result = await addWorkoutComment(data);
        setMessage(result.error || "");
        if (result.success) { form.reset(); setComposing(false); router.refresh(); }
      } catch { setMessage("Connection interrupted. Please try again."); }
    });
  };
  if (!thread.length && (viewer === "member" || readOnly)) return null;
  return <div className="habit-comments">
    {thread.map(c => <p key={c.id} className={c.author_id === ownerId ? "habit-comment mine-member" : "habit-comment from-coach"}>
      <span>{author(c)}</span>{c.body}
    </p>)}
    {readOnly ? null : thread.length || composing ? <form className="habit-comment-form" method="post" onSubmit={submit}>
      <input type="hidden" name="logId" value={logId} />
      <label>
        <span className="sr-only">{thread.length ? "Reply" : "Comment"} on {title}</span>
        <textarea name="body" rows={2} maxLength={1000} required placeholder={thread.length ? "Write a reply" : "Leave a comment on this workout"} />
      </label>
      <button className="button secondary" disabled={!ready || pending}>{pending ? "Sending…" : thread.length ? "Reply" : "Comment"}</button>
    </form> : <button type="button" className="habit-comment-start" onClick={() => setComposing(true)}>Comment on this workout</button>}
    <p role="status" aria-live="polite">{message}</p>
  </div>;
}
