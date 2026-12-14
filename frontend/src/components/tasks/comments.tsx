"use client";

import { useState, type FormEvent } from "react";
import { useAddComment, useComments, useDeleteComment, useEditComment } from "@/hooks/use-tasks";
import { errorMessage } from "@/lib/api";
import { formatDateTime, timeAgo } from "@/lib/format";
import { EVENTS, track } from "@/lib/tracking";
import type { Comment } from "@/lib/types";
import { useAuth } from "../auth-provider";
import { Button } from "../ui/button";
import { Textarea } from "../ui/field";
import { Alert, Avatar } from "../ui/misc";
import { PageLoader } from "../ui/spinner";
import { useToast } from "../ui/toast";

const PAGE = 20;

export function Comments({ taskId }: { taskId: string }) {
  const { user } = useAuth();
  const [limit, setLimit] = useState(PAGE);
  const comments = useComments(taskId, limit);
  const add = useAddComment(taskId);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const text = body.trim();
    if (!text) return;
    setError(null);
    try {
      await add.mutateAsync(text);
      track(EVENTS.commentAdded, { taskId, length: text.length });
      setBody("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const total = comments.data?.meta.total ?? 0;

  return (
    <section aria-labelledby="comments-heading">
      <h2 id="comments-heading" className="text-sm font-semibold text-slate-900">
        Comments {total > 0 && <span className="font-normal text-slate-500">({total})</span>}
      </h2>

      {comments.isPending ? (
        <PageLoader label="Loading comments…" />
      ) : comments.isError ? (
        <div className="mt-3">
          <Alert>{errorMessage(comments.error)}</Alert>
        </div>
      ) : (
        <>
          {total === 0 && <p className="mt-3 text-sm text-slate-500">No comments yet. Start the conversation.</p>}
          <ul className="mt-4 space-y-4">
            {comments.data.data.map((c) => (
              <CommentItem key={c.id} taskId={taskId} comment={c} />
            ))}
          </ul>
          {total > comments.data.data.length && (
            <Button variant="ghost" size="sm" className="mt-3" loading={comments.isFetching} onClick={() => setLimit((l) => Math.min(100, l + PAGE))}>
              Show more comments
            </Button>
          )}
        </>
      )}

      <form onSubmit={handleSubmit} className="mt-6 flex gap-3">
        {user && <Avatar name={user.name} className="mt-1 size-8 text-xs" />}
        <div className="flex-1 space-y-2">
          {error && <Alert>{error}</Alert>}
          <Textarea
            aria-label="Add a comment"
            placeholder="Write a comment…"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={5000}
            rows={3}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSubmit(e);
            }}
          />
          <div className="flex items-center justify-between gap-2">
            <span className="hidden text-xs text-slate-400 sm:inline">⌘/Ctrl + Enter to send</span>
            <Button type="submit" size="sm" loading={add.isPending} disabled={!body.trim()}>
              Comment
            </Button>
          </div>
        </div>
      </form>
    </section>
  );
}

function CommentItem({ taskId, comment }: { taskId: string; comment: Comment }) {
  const notify = useToast();
  const edit = useEditComment(taskId);
  const remove = useDeleteComment(taskId);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const edited = new Date(comment.updatedAt).getTime() - new Date(comment.createdAt).getTime() > 1000;

  async function save() {
    try {
      await edit.mutateAsync({ id: comment.id, body: draft.trim() });
      setEditing(false);
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  }

  async function handleDelete() {
    if (!window.confirm("Delete this comment?")) return;
    try {
      await remove.mutateAsync(comment.id);
      track(EVENTS.commentDeleted, { taskId });
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  }

  return (
    <li className="flex gap-3">
      <Avatar name={comment.author.name} className="mt-0.5 size-8 text-xs" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-sm font-medium text-slate-900">{comment.author.name}</span>
          <time dateTime={comment.createdAt} title={formatDateTime(comment.createdAt)} className="text-xs text-slate-500">
            {timeAgo(comment.createdAt)}
            {edited && " · edited"}
          </time>
        </div>
        {editing ? (
          <div className="mt-1 space-y-2">
            <Textarea aria-label="Edit comment" value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} maxLength={5000} />
            <div className="flex gap-2">
              <Button size="sm" onClick={save} loading={edit.isPending} disabled={!draft.trim()}>
                Save
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <p className="mt-0.5 text-sm break-words whitespace-pre-wrap text-slate-700">{comment.body}</p>
        )}
        {!editing && (comment.canEdit || comment.canDelete) && (
          <div className="mt-1 flex gap-3 text-xs">
            {comment.canEdit && (
              <button type="button" className="text-slate-500 hover:text-slate-800" onClick={() => setEditing(true)}>
                Edit
              </button>
            )}
            {comment.canDelete && (
              <button type="button" className="text-slate-500 hover:text-red-600" onClick={handleDelete}>
                Delete
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
