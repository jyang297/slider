import Link from "next/link";

const allPosts = [
  { id: "alpha", title: "Welcome to the lab", date: "2026-04-01" },
  { id: "beta", title: "Why interactive overlays matter", date: "2026-04-03" },
  { id: "gamma", title: "Recipes vs scenarios", date: "2026-04-08" },
  { id: "delta", title: "Multi-page graphs in uiprobe", date: "2026-04-12" },
];

export default function PostsListPage() {
  return (
    <main>
      <h1 data-uiprobe="posts-list-heading" style={{ marginTop: 0 }}>All posts</h1>
      <ul data-uiprobe="posts-list" style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {allPosts.map((post) => (
          <li
            key={post.id}
            data-uiprobe={`posts-list-item-${post.id}`}
            style={{
              padding: "12px 0",
              borderBottom: "1px solid var(--border)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
            }}
          >
            <Link href={`/posts/${post.id}`} style={{ fontSize: 15 }}>
              {post.title}
            </Link>
            <span style={{ color: "var(--muted)", fontSize: 12 }}>{post.date}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
