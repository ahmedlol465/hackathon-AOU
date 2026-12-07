import { translate, useI18n } from "../../shared/i18n";
import type { Business } from "@aou/shared";
import { nextPage, progressOf, type BizData, type Page } from "../../shared/model/workspace";
import { Icon, Loading, Soon } from "../../shared/ui";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtDate = (iso: string) => {
  const [, m, dd] = iso.split("-");
  return `${translate(MONTHS[Number(m) - 1]!)} ${Number(dd)}`;
};

const NEXT_MSG: Partial<Record<Page, string>> = {
  business: "finish your brand interview",
  creating: "create your marketing plan",
};

export function Dashboard({ name, business, d, go }: { name: string; business: Business; d: BizData; go: (p: Page) => void }) {
  const { tx } = useI18n();
  if (!d.loaded) return <Loading rows={4} />;
  const prog = progressOf(d);
  const next = nextPage(d);
  const upcoming = [...d.calendar].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
  const ready = d.posts.filter((p) => p.status === "draft_ready").length;
  const planMsg = prog.strategy ? tx("generate and approve your calendar") : tx("review and approve your strategy");

  const stats: { icon: string; label: string; value: string | null }[] = [
    { icon: "pen", label: tx("Total content"), value: String(d.posts.length) },
    { icon: "cal", label: tx("Scheduled posts"), value: String(d.calendar.length) },
    { icon: "chart", label: tx("Engagement"), value: null },
    { icon: "user", label: tx("New followers"), value: null },
  ];

  return (
    <>
      <div className="page-title row">
        <div>
          <h2>{tx("Welcome back,")} {name.split(" ")[0]}!</h2>
          <p className="muted">{tx("Here's what's happening with")} {business.name}.</p>
        </div>
        <span className="soon-wrap">
          <select disabled aria-label={tx("Date range (coming soon)")} title={tx("Coming soon")}><option>{tx("Last 30 days")}</option></select>
          <Soon />
        </span>
      </div>

      {(NEXT_MSG[next] ?? (next === "plan" ? planMsg : undefined)) && (
        <div className="nextup">
          <span>{tx("Next:")} {NEXT_MSG[next] ? tx(NEXT_MSG[next]!) : planMsg}</span>
          <button onClick={() => go(next)}>{tx("Go there")} <Icon name="arrow" size={15} /></button>
        </div>
      )}
      {prog.calendar && ready > 0 && (
        <div className="nextup">
          <span>{ready} {ready === 1 ? tx("post is") : tx("posts are")}{tx("waiting for your review")}</span>
          <button onClick={() => go("studio")}>{tx("Review")} <Icon name="arrow" size={15} /></button>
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
          <div className="card-head"><h3><Icon name="chart" />{tx("Marketing performance")}</h3><Soon /></div>
          <div className="chart-placeholder">
            <Icon name="chart" size={30} />
            <p>{tx("Charts turn on once posts are published and results come back. Publishing is coming soon, so there are no real numbers yet.")}</p>
          </div>
        </div>
        <div className="card">
          <div className="card-head"><h3><Icon name="cal" />{tx("Upcoming content")}</h3>{upcoming.length > 0 && <button className="link" onClick={() => go("plan")}>{tx("View all")}</button>}</div>
          {upcoming.length === 0 ? (
            <p className="muted">{tx("Nothing scheduled yet.")} {prog.strategy ? tx("Generate your calendar to fill this.") : tx("Approve your strategy first.")}</p>
          ) : (
            <ul className="up-list">
              {upcoming.map((e) => (
                <li key={e.id}>
                  <span className="up-date">{fmtDate(e.date)}</span>
                  <span className="grow"><strong>{e.topic}</strong><small className="muted">{e.pillar}</small></span>
                  <span className="badge brand">{tx(e.channel)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
