import Link from "next/link";

const posts = [
  { id: "alpha", title: "Welcome to the lab", body: "First post in the test corpus." },
  { id: "beta", title: "Why interactive overlays matter", body: "A brief defense of human-in-the-loop testing." },
  { id: "gamma", title: "Recipes vs scenarios", body: "When to use which, with worked examples." },
];

export default function HomePage() {
  return (
    <main>
      <section className="hero">
        <p className="eyebrow">uiprobe lab</p>
        <h1 data-uiprobe="hero-heading">Test surfaces, on purpose.</h1>
        <p>
          A multi-page Next.js sandbox for exercising every uiprobe path: review,
          ask, judge, interactive. Look around — several intentional bugs are
          waiting for you to find them.
        </p>
      </section>

      <section data-uiprobe="post-list">
        <h2 style={{ marginTop: 0, fontSize: 16, color: "var(--muted)" }}>Recent posts</h2>
        <div className="cards">
          {posts.map((post) => (
            <Link
              key={post.id}
              href={`/posts/${post.id}`}
              className="card"
              data-uiprobe={`post-card-${post.id}`}
            >
              <h3>{post.title}</h3>
              <p>{post.body}</p>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
