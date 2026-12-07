import { businessApi } from "./business.api";
import { useState, type FormEvent } from "react";
import type { Business } from "@aou/shared";

import { useAction } from "../../shared/hooks/useAction";
import { Empty, Icon, Loading, PageTitle } from "../../shared/ui";
import { t } from "../../shared/i18n";

const COUNTRIES: [string, string][] = [["EG", "Egypt"], ["SA", "Saudi Arabia"], ["AE", "United Arab Emirates"], ["JO", "Jordan"], ["KW", "Kuwait"], ["MA", "Morocco"], ["TR", "Turkey"], ["GB", "United Kingdom"], ["US", "United States"], ["DE", "Germany"], ["FR", "France"], ["IN", "India"]];

export function BusinessList({ businesses, onOpen, onCreated }: { businesses: Business[] | null; onOpen: (b: Business) => void; onCreated: (b: Business) => void }) {
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [description, setDescription] = useState("");
  const [country, setCountry] = useState("");
  const [offerings, setOfferings] = useState("");
  const [audience, setAudience] = useState("");
  const [tone, setTone] = useState("");
  const [notes, setNotes] = useState("");
  const { busy, error, run } = useAction();

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const intake = Object.fromEntries(Object.entries({ offerings, audience, tone, notes }).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()]));
    const b = await run(() => businessApi.createBusiness({
      name, industry,
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(country ? { country } : {}),
      ...(Object.keys(intake).length ? { intake } : {}),
    }));
    if (b) onCreated(b);
  };

  return (
    <>
      <PageTitle title={t("Your businesses")} sub={t("Pick a business to continue, or register a new one.")} />
      {businesses === null ? <Loading rows={2} /> : businesses.length === 0 ? (
        <Empty icon="plus" title={t("No business yet")}>{t("Register your first business below. The AI will interview you and build your marketing plan.")}</Empty>
      ) : (
        <div className="biz-grid">
          {businesses.map((b) => (
            <button key={b.id} className="biz" onClick={() => onOpen(b)}>
              <span className="avatar">{b.name.slice(0, 1).toUpperCase()}</span>
              <span className="meta"><strong>{b.name}</strong><span className="muted">{b.industry}</span></span>
              <Icon name="arrow" />
            </button>
          ))}
        </div>
      )}
      <form className="card" onSubmit={create}>
        <div className="card-head"><h3>{t("Register a business")}</h3></div>
        <div className="grid-2">
          <label>{t("Business name")}<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} /></label>
          <label>{t("Industry")}<input value={industry} onChange={(e) => setIndustry(e.target.value)} required maxLength={80} placeholder={t("e.g. coffee shop, fashion, dental clinic")} /></label>
        </div>
        <div className="grid-2">
          <label>{t("Country")}<select value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">{t("Select a country")}</option>
            {COUNTRIES.map(([code, label]) => <option key={code} value={code}>{t(label)}</option>)}
          </select></label>
          <label>{t("What do you sell? (products or services)")}<input value={offerings} onChange={(e) => setOfferings(e.target.value)} maxLength={1000} placeholder={t("e.g. specialty coffee, pastries")} /></label>
        </div>
        <label>{t("What do you do? (optional)")}<textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={2} /></label>
        <div className="grid-2">
          <label>{t("Who are your customers?")}<input value={audience} onChange={(e) => setAudience(e.target.value)} maxLength={500} placeholder={t("e.g. students, remote workers")} /></label>
          <label>{t("How should your brand sound?")}<input value={tone} onChange={(e) => setTone(e.target.value)} maxLength={300} placeholder={t("e.g. warm, playful")} /></label>
        </div>
        <label>{t("Anything else the AI should know? (optional)")}<textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} rows={2} /></label>
        <p className="muted small">{t("The AI interview uses this, so it only asks about what is missing.")}</p>
        {error && <p role="alert" className="error">{error}</p>}
        <button disabled={busy}>{t(busy ? "Saving..." : "Register business")}</button>
      </form>
    </>
  );
}
