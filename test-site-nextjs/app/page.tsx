import BottomActionBar from "./components/BottomActionBar";
import BrokenModalTrigger from "./components/BrokenModalTrigger";
import ComposerModal from "./components/ComposerModal";
import LiveStatus from "./components/LiveStatus";

export default function Page() {
  return (
    <>
      <div className="shell">
        <header className="hero">
          <p className="eyebrow">UI Debugger Test Surface · Next.js</p>
          <h1 data-uiprobe="hero-heading">This heading is intentionally placed badly</h1>
          <p className="subcopy">
            Same lab defects, but rendered through Next.js App Router so the debugger can prove it
            handles hydration, client components, and SSR markup.
          </p>
          <LiveStatus />
        </header>

        <section className="actions">
          <ComposerModal />
          <BrokenModalTrigger />
        </section>

        <section className="cards">
          <article className="card">
            <h2>Other test surface</h2>
            <p>There is also an oversized badge to give the debugger another obvious layout smell.</p>
            <span className="badge">TOO MUCH BADGE</span>
          </article>

          <article className="card">
            <h2>Upload path</h2>
            <p>The modal keeps submit enabled while upload is still loading. That is intentional for the test.</p>
          </article>
        </section>
      </div>

      <BottomActionBar />
    </>
  );
}
