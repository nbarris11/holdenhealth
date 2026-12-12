import {createClient} from "@/lib/supabase/server";
import {detroitToday,dateLabel} from "@/lib/challenge";
import {commentsByLog,minutesLabel,unreadWorkoutLogs,workoutCommentRows} from "@/lib/workout-comments";
import WorkoutLogComments,{MarkWorkoutNotesRead} from "@/components/workout-log-comments";
import Link from "next/link";
export default async function PersonalWorkoutList({relationshipId,memberId,preview=false}: {relationshipId:string;memberId:string;preview?:boolean}) {
 const db=await createClient();
 const [workouts,logs]=await Promise.all([
  db.from("challenge_workouts").select("id,title,minutes,publish_on").eq("relationship_id",relationshipId).eq("published",true).eq("archived",false).lte("publish_on",detroitToday()).order("publish_on",{ascending:false}),
  db.from("challenge_workout_logs").select("id,workout_title,completed_at,status,elapsed_seconds,note").eq("relationship_id",relationshipId).order("completed_at",{ascending:false}).limit(100),
 ]);
 if(workouts.error||logs.error)throw new Error("Your workouts could not be loaded.");
 const logIds=(logs.data??[]).map(l=>l.id);
 const {comments,failed}=workoutCommentRows(logIds.length?await db.from("workout_log_comments").select("*").in("log_id",logIds):{data:[],error:null});
 const threads=commentsByLog(comments);
 const noted=(logs.data??[]).filter(l=>threads.has(l.id));
 const date=(value:string)=>new Date(value).toLocaleDateString("en-US",{timeZone:"America/Detroit"});
 return <section className="panel" id="assigned-workouts"><h2>Your workouts</h2><p>Open a workout for exercises, reps, demonstrations, and your timer.</p>{workouts.data?.length ? workouts.data.map(w=><article className="soft-note" key={w.id}><h3>{w.title}</h3><p>{dateLabel(w.publish_on)} · {w.minutes} minutes</p><Link className="button primary" href={`/portal/workouts/${w.id}${preview?"?preview=1":""}`}>{preview?"Preview workout":"Open workout"}</Link></article>):<p>Kelsey will add your next workout here.</p>}
 {!preview && <div className="button-row"><Link className="button secondary" href="/portal/training/habits">Weekly habits</Link><Link className="button secondary" href="/portal/progress">My progress</Link></div>}
 {failed&&<p className="soft-note" role="status">Notes from Kelsey could not load. Refresh to try again.</p>}
 {noted.length>0&&<div id="workout-notes" style={{scrollMarginTop:80}}><h3>Notes from Kelsey on your workouts</h3>{!preview&&<MarkWorkoutNotesRead logIds={unreadWorkoutLogs(comments,memberId)}/>}{noted.map(l=><article className="soft-note" key={l.id}><strong>{l.workout_title}</strong><p>{date(l.completed_at)} · {l.status==="completed"?"Completed":"Partial"}{minutesLabel(l.elapsed_seconds)}</p>{l.note&&<p>{l.note}</p>}<WorkoutLogComments logId={l.id} title={l.workout_title} thread={threads.get(l.id)??[]} ownerId={memberId} viewer="member" readOnly={preview}/></article>)}</div>}
 {(logs.data?.length??0)>0&&<details><summary>Recent workout history · {logs.data?.filter(l=>l.status==="completed").length} completed in the latest 100 sessions</summary>{logs.data?.map(l=><article className="soft-note" key={l.id}><strong>{l.workout_title}</strong><p>{date(l.completed_at)} · {l.status==="completed"?"Completed":"Partial"}{minutesLabel(l.elapsed_seconds)}</p>{l.note&&<p>{l.note}</p>}</article>)}</details>}</section>;
}
