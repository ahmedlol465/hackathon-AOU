import { Auth, TokenPage } from "../features/auth";
import { BusinessList } from "../features/business";
import { AppShell } from "./AppShell";
import { WorkspaceRouter } from "./WorkspaceRouter";
import { useWorkspace } from "./model/use-workspace";

/** The two links the API mails: they carry their token in the query string. */
function mailedLink(): "reset" | "verify" | null {
  const path = window.location.pathname.replace(/\/+$/, "");
  return path === "/reset-password" ? "reset" : path === "/verify-email" ? "verify" : null;
}

export function App() {
  const workspace = useWorkspace();
  const link = mailedLink();
  if (link) return <TokenPage kind={link} />;
  if (!workspace.authed) return <Auth onDone={workspace.signIn} />;
  const { businesses, businessError, current, page, user, d, refresh, go, signOut } = workspace;
  return <AppShell businesses={businesses} current={current} page={page} user={user} posts={d.posts}
    review={d.posts.filter((p) => p.status === "draft_ready").length} onNavigate={go} onPickBusiness={workspace.pickBusiness}
    onOpenPost={workspace.openPost} signOut={signOut}>
    {businessError ? <div className="card"><p role="alert" className="error">{businessError}</p><button onClick={() => void workspace.load()}>Retry loading</button></div>
      : !current ? <BusinessList businesses={businesses} onOpen={workspace.openBusiness} onCreated={workspace.addBusiness} />
      : d.error ? <div className="card"><p role="alert" className="error">{d.error}</p><button onClick={() => void refresh()}>Retry loading</button></div>
      : <WorkspaceRouter page={page} business={current} d={d} refresh={refresh} go={go} name={user?.name ?? "there"} signOut={signOut} openPostId={workspace.postId} openPost={workspace.openPost} />}
  </AppShell>;
}
