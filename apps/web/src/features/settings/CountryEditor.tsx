import { useState } from "react";
import { COUNTRY_CODES, type Business } from "@aou/shared";
import { locale, t } from "../../shared/i18n";
import { useAction } from "../../shared/hooks/useAction";
import { settingsApi } from "./settings.api";

const countryName = (code: string) => {
  try { return new Intl.DisplayNames([locale()], { type: "region" }).of(code) ?? code; } catch { return code; }
};

/** The workspace country the plan and its language follow, set in place. */
export function CountryEditor({ business, onSaved }: { business: Business; onSaved: () => Promise<unknown> }) {
  const [code, setCode] = useState(business.country ?? "");
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  const save = () => void run(async () => {
    if (!code) return;
    await settingsApi.setCountry(business.id, code);
    setSaved(true);
    await onSaved();
  });
  return (
    <div className="country-editor" id="workspace-country">
      <label>{t("Country")}
        <select value={code} onChange={(event) => { setCode(event.target.value); setSaved(false); }} aria-label={t("Workspace country")}>
          <option value="">{t("Not specified")}</option>
          {COUNTRY_CODES.map((option) => <option key={option} value={option}>{countryName(option)}</option>)}
        </select>
      </label>
      {code !== (business.country ?? "") && (
        <button className="secondary" onClick={save} disabled={busy || !code}>{t(busy ? "Saving..." : "Save country")}</button>
      )}
      {saved && <span role="status" className="muted small">{t("Country saved.")}</span>}
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}
