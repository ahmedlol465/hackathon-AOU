import type { Business } from "@aou/shared";
import type { BizData, Page } from "../shared/model/workspace";
import { Analytics } from "../features/analytics";
import { Business as BusinessPage } from "../features/business";
import { Creating, Plan } from "../features/planning";
import { Dashboard } from "../features/dashboard";
import { Media } from "../features/media";
import { Settings } from "../features/settings";
import { Studio } from "../features/posts";

/** Workspace view selection lives at the app boundary; features do not import app code. */
export function WorkspaceRouter({ page, business, d, refresh, go, name, signOut, openPostId, openPost }: {
  page: Page; business: Business; d: BizData; refresh: () => Promise<void>; go: (page: Page) => void; name: string; signOut: () => void;
  /** A post in the address bar, so /b/<id>/posts/<postId> opens that post. */
  openPostId?: string | null; openPost?: (postId: string | null) => void;
}) {
  switch (page) {
    case "dashboard": return <Dashboard name={name} business={business} d={d} go={go} />;
    case "business": return <BusinessPage business={business} d={d} refresh={refresh} go={go} />;
    case "creating": return <Creating business={business} d={d} refresh={refresh} go={go} />;
    case "plan": return <Plan business={business} d={d} refresh={refresh} go={go} />;
    case "studio": return <Studio business={business} d={d} refresh={refresh} go={go} selectedPostId={openPostId ?? null} onOpenPost={(id) => openPost?.(id)} />;
    case "media": return <Media d={d} refresh={refresh} go={go} />;
    case "analytics": return <Analytics business={business} />;
    case "settings": return <Settings business={business} refresh={refresh} onRedo={() => go("business")} onSignOut={signOut} />;
  }
}
