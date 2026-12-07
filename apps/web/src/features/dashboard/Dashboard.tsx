import type { Business } from "@aou/shared";
import { nextPage, progressOf, type BizData, type Page } from "../../shared/model/workspace";
import { Icon, Loading, Soon } from "../../shared/ui";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtDate = (iso: string) => {
  const [, m, dd] = iso.split("-");
  return `${MONTHS[Number(m) - 1]} ${Number(dd)}`;
};

const NEXT_MSG: Partial<Record<Page, string>> = {
  business: "finish your brand interview",
  creating: "create your marketing plan",
};

export function Dashboard({ name, business, d, go }: { name: string; business: Business; d: BizData; go: (p: Page) => void }) {
  if (!d.loaded) return <Loading rows={4} />;
  const prog = progressOf(d);
  const next = nextPage(d);
  const upcoming = [...d.calendar].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
  const ready = d.posts.filter((p) => p.status === "draft_ready").length;
  const planMsg = prog.strategy ? "generate and approve your calendar" : "review and approve your strategy";

  const stats: { icon: string; label: string; value: string | null }[] = [
    { icon: "pen", label: "Total content", value: String(d.posts.length) },
    { icon: "cal", label: "Scheduled posts", value: String(d.calendar.length) },
    { icon: "chart", label: "Engagement", value: null },
    { icon: "user", label: "New followers", value: null },
  ];

  return (
    <>
      <div className="page-title row">
        <div>
          <h2>Welcome back, {name.split(" ")[0]}!</h2>
          <p className="muted">Here's what's happening with {business.name}.</p>
        </div>
        <span className="soon-wrap">
          <select disabled aria-label="Date range (coming soon)" title="Coming soon"><option>Last 30 days</option></select>
          <Soon />
        </span>
      </div>

      {(NEXT_MSG[next] ?? (next === "plan" ? planMsg : undefined)) && (
        <div className="nextup">
          <span>Next: {NEXT_MSG[next] ?? planMsg}</span>
          <button onClick={() => go(next)}>Go there <Icon name="arrow" size={15} /></button>
        </div>
      )}
      {prog.calendar && ready > 0 && (
        <div className="nextup">
          <span>{ready} {ready === 1 ? "post is" : "posts are"} waiting for your review</span>
          <button onClick={() => go("studio")}>Review <Icon name="arrow" size={15} /></button>
        </div>
      )}

      <div className="stat-grid">
        {stats.map((s) => (
          <div className="stat-card" key={s.label}>
            <span className="stat-ico"><Icon name={s.icon} size={18} /></span>
            <div>
              <span className="stat-label">{s.label}</span>
              {s.value === null ? <strong className="stat-value">— <Soon /></strong> : <strong className="stat-value">{s.value}</strong>}
            </div>
          </div>
        ))}
      </div>

      <div className="dash-grid">
        <div className="card">
          <div className="card-head"><h3><Icon name="chart" /> Marketing performance</h3><Soon /></div>
          <div className="chart-placeholder">
            <Icon name="chart" size={30} />
            <p>Charts turn on once posts are published and results come back. Publishing is coming soon, so there are no real numbers yet.</p>
          </div>
        </div>
        <div className="card">
          <div className="card-head"><h3><Icon name="cal" /> Upcoming content</h3>{upcoming.length > 0 && <button className="link" onClick={() => go("plan")}>View all</button>}</div>
          {upcoming.length === 0 ? (
            <p className="muted">Nothing scheduled yet. {prog.strategy ? "Generate your calendar to fill this." : "Approve your strategy first."}</p>
          ) : (
            <ul className="up-list">
              {upcoming.map((e) => (
                <li key={e.id}>
                  <span className="up-date">{fmtDate(e.date)}</span>
                  <span className="grow"><strong>{e.topic}</strong><small className="muted">{e.pillar}</small></span>
                  <span className="badge brand">{e.channel}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
