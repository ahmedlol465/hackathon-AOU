import { useCallback, useRef, useState } from "react";
import { errorMessage } from "../api/http";
import { useI18n } from "../i18n";

/** Runs an async action, tracks busy + error text. */
export function useAction() {
  useI18n();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ cause: unknown } | null>(null);
  const inFlight = useRef(false);
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (inFlight.current) return undefined;
    inFlight.current = true;
    setBusy(true); setFailure(null);
    try { return await fn(); } catch (e) { setFailure({ cause: e }); return undefined; } finally { inFlight.current = false; setBusy(false); }
  }, []);
  return { busy, error: failure ? errorMessage(failure.cause) : null, run, clear: () => setFailure(null) };
}
