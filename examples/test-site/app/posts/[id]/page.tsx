"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import DeleteConfirmModal from "../../components/DeleteConfirmModal";

const KNOWN_POSTS: Record<string, { title: string; body: string }> = {
  alpha: {
    title: "Welcome to the lab",
    body: "This corpus exists to give uiprobe something to drive. Look at the heading on the home page; it isn't where you'd expect.",
  },
  beta: {
    title: "Why interactive overlays matter",
    body: "Tagging the moment before a journey advances lets a human annotate context only they can see. That context becomes input for the next agent run.",
  },
  gamma: {
    title: "Recipes vs scenarios",
    body: "Recipes encode 'always check this'. Scenarios encode 'try this once'. Both have their place.",
  },
  delta: {
    title: "Multi-page graphs in uiprobe",
    body: "When the test app has more than one page, you can finally draw the relationships between surfaces. We're using this app to drive that exact feature.",
  },
};

export default function PostDetailPage() {
  const params = useParams();
  const id = (params?.id as string) ?? "";
  const post = KNOWN_POSTS[id];
  const [confirmOpen, setConfirmOpen] = useState(false);

  // BUG: when post is unknown, the page renders a blank surface instead of a
  // proper 404. A reader hitting /posts/zzz sees nothing.
  if (!post) {
    return <main data-uiprobe="post-not-found"></main>;
  }

  return (
    <main>
      <Link href="/posts" style={{ fontSize: 12, color: "var(--muted)" }}>
        ← all posts
      </Link>
      <article data-uiprobe={`post-${id}`} style={{ marginTop: 12 }}>
        <h1 data-uiprobe="post-title" style={{ marginTop: 6 }}>{post.title}</h1>
        <p style={{ color: "var(--muted)", fontSize: 13 }}>post id: {id}</p>
        <p style={{ marginTop: 16, lineHeight: 1.6 }}>{post.body}</p>
      </article>
      <div style={{ marginTop: 32, paddingTop: 16, borderTop: "1px solid var(--border)" }}>
        <button
          data-uiprobe="post-delete-trigger"
          className="danger"
          type="button"
          onClick={() => setConfirmOpen(true)}
        >
          Delete post
        </button>
      </div>
      {confirmOpen && (
        <DeleteConfirmModal postId={id} onClose={() => setConfirmOpen(false)} />
      )}
    </main>
  );
}
