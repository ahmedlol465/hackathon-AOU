import { Icon, Soon } from "../ui";

const KPIS = ["Total reach", "Engagement rate", "Conversions", "ROI"];
const TABS = ["Overview", "Content Performance", "Audience", "Revenue"];

export function Analytics() {
  return (
    <>
      <div className="page-title row">
        <div>
          <h2>Analytics</h2>
          <p className="muted">Results from your published posts.</p>
        </div>
        <span className="soon-wrap">
          <select disabled aria-label="Date range (coming soon)" title="Coming soon"><option>Last 30 days</option></select>
          <Soon />
        </span>
      </div>
      <div className="seg" role="tablist" aria-label="Analytics views" style={{ marginBottom: 16 }}>
        {TABS.map((t, i) => (
          <button key={t} className={`seg-item${i === 0 ? " active" : ""}`} role="tab" aria-selected={i === 0} disabled={i > 0} title={i > 0 ? "Coming soon" : undefined}>
            {t}{i > 0 && <> <Soon /></>}
          </button>
        ))}
      </div>
      <div className="stat-grid">
        {KPIS.map((k) => (
          <div className="stat-card" key={k}>
            <span className="stat-ico"><Icon name="chart" size={18} /></span>
            <div>
              <span className="stat-label">{k}</span>
              <strong className="stat-value">— <Soon /></strong>
            </div>
          </div>
        ))}
      </div>
      <div className="card">
        <div className="card-head"><h3><Icon name="chart" /> Performance</h3><Soon /></div>
        <div className="chart-placeholder tall">
          <Icon name="chart" size={30} />
          <p>Analytics turn on after publishing launches and posts start collecting results. Everything on this page is a placeholder; there are no real numbers yet.</p>
        </div>
      </div>
    </>
  );
}
