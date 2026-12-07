import { useI18n } from "../shared/i18n";
import { Auth } from "../features/auth";
import { BusinessList } from "../features/business";
import { AppShell } from "./AppShell";
import { WorkspaceRouter } from "./WorkspaceRouter";
import { useWorkspace } from "./model/use-workspace";

export function App() {
  const { tx } = useI18n();
  const workspace = useWorkspace();
  if (!workspace.authed) return <Auth onDone={workspace.signIn} />;
  const { businesses, businessError, current, page, user, d, refresh, go, signOut } = workspace;
  return <AppShell businesses={businesses} current={current} page={page} user={user}
    review={d.posts.filter((p) => p.status === "draft_ready").length} posts={d.posts} onOpenPost={workspace.openPost} onNavigate={go} onPickBusiness={workspace.pickBusiness} signOut={signOut}>
    {businessError ? <div className="card"><p role="alert" className="error">{businessError}</p><button onClick={() => void workspace.load()}>{tx("Retry loading")}</button></div>
      : !current ? <BusinessList businesses={businesses} onOpen={workspace.openBusiness} onCreated={workspace.addBusiness} />
      : d.error && !d.loaded ? <div className="card"><p role="alert" className="error">{d.error}</p><button onClick={() => void refresh()}>{tx("Retry loading")}</button></div>
      : <>{d.error && <p className="connection-notice" role="status">{d.error} <button className="link" onClick={() => void refresh()}>{tx("Retry loading")}</button></p>}<WorkspaceRouter key={current.id} page={page} business={current} d={d} refresh={refresh} go={go} name={user?.name ?? ""} signOut={signOut} selectedPostId={workspace.selectedPostId} onOpenPost={workspace.openPost} /></>}
  </AppShell>;
}
