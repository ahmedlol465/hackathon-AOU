import { useI18n } from "../../shared/i18n";
import { businessApi } from "./business.api";
import { useState, type FormEvent } from "react";
import { businessRegistrationInput, COUNTRY_CODES, type Business } from "@aou/shared";
import { getLocale } from "../../shared/i18n";

import { useAction } from "../../shared/hooks/useAction";
import { Empty, Icon, Loading, PageTitle } from "../../shared/ui";

const countryName = (code: string) => new Intl.DisplayNames([getLocale()], { type: "region" }).of(code) ?? code;

export function BusinessList({ businesses, onOpen, onCreated }: { businesses: Business[] | null; onOpen: (b: Business) => void; onCreated: (b: Business) => void }) {
  const { tx } = useI18n();
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [description, setDescription] = useState("");
  const [country, setCountry] = useState("");
  const [offerings, setOfferings] = useState("");
  const [audience, setAudience] = useState("");
  const [tone, setTone] = useState("");
  const [notes, setNotes] = useState("");
  const [validation, setValidation] = useState<Record<string, string>>({});
  const [language, setLanguage] = useState<"ar" | "en">(getLocale());
  const { busy, error, run } = useAction();

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const intake = Object.fromEntries(Object.entries({ offerings, audience, tone, notes }).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()]));
    const parsed = businessRegistrationInput.safeParse({ name: name.trim(), industry: industry.trim(), description: description.trim(), country, intake: { ...intake, language } });
    if (!parsed.success) {
      const messages: Record<string, string> = { name: tx("Enter your business name."), industry: tx("Enter your industry."), country: tx("Choose a country."), description: tx("Describe your business in at least 10 characters.") };
      setValidation(Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), messages[String(issue.path[0])] ?? tx("Please check this field.")])));
      return;
    }
    setValidation({});
    const b = await run(() => businessApi.createBusiness(parsed.data));
    if (b) onCreated(b);
  };

  return (
    <>
      <span className="eyebrow overline">Sanad / {tx("Build your foundation")}</span><PageTitle title={tx("Your businesses")} sub={tx("Pick a business to continue, or register a new one.")} />
      {businesses === null ? <Loading rows={2} /> : businesses.length === 0 ? (
        <Empty icon="plus" title={tx("No business yet")}>{tx("Register your first business below. The AI will interview you and build your marketing plan.")}</Empty>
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
      <form className="card" onSubmit={create} noValidate>
        <div className="card-head"><h3>{tx("Register a business")}</h3></div>
        <p className="muted small">{tx("Business name, industry, country and description are required.")}</p>
        <div className="grid-2">
          <div><label>{tx("Business name")}<input aria-label={tx("Business name")} value={name} onChange={(e) => setName(e.target.value)} required aria-invalid={!!validation.name} aria-describedby={validation.name ? "business-name-error" : undefined} maxLength={120} /></label>{validation.name && <p className="field-error" id="business-name-error">{validation.name}</p>}</div>
          <div><label>{tx("Industry")}<input aria-label={tx("Industry")} value={industry} onChange={(e) => setIndustry(e.target.value)} required aria-invalid={!!validation.industry} aria-describedby={validation.industry ? "business-industry-error" : undefined} maxLength={80} placeholder={tx("e.g. coffee shop, fashion, dental clinic")} /></label>{validation.industry && <p className="field-error" id="business-industry-error">{validation.industry}</p>}</div>
        </div>
        <div className="grid-2">
          <div><label>{tx("Country")}<select aria-label={tx("Country")} value={country} onChange={(e) => setCountry(e.target.value)} required aria-invalid={!!validation.country} aria-describedby={validation.country ? "business-country-error" : undefined}>
            <option value="">{tx("Select a country")}</option>
            {COUNTRY_CODES.map((code) => <option key={code} value={code}>{countryName(code)}</option>)}
          </select></label>{validation.country && <p className="field-error" id="business-country-error">{validation.country}</p>}</div>
          <label>{tx("What do you sell? (products or services)")}<input value={offerings} onChange={(e) => setOfferings(e.target.value)} maxLength={1000} placeholder={tx("e.g. specialty coffee, pastries")} /></label>
        </div>
        <label>{tx("Business description")}<textarea aria-label={tx("Business description")} dir="auto" value={description} onChange={(e) => setDescription(e.target.value)} required minLength={10} aria-invalid={!!validation.description} aria-describedby={validation.description ? "business-description-hint business-description-error" : "business-description-hint"} maxLength={2000} rows={3} /></label>
        <p className="muted small" id="business-description-hint">{tx("Describe your products, what makes you different, and who you serve. The AI uses this in market and cultural analysis.")}</p>
        {validation.description && <p className="field-error" id="business-description-error">{validation.description}</p>}
        <label>{tx("Content language")}<select aria-label={tx("Content language")} value={language} onChange={(e) => setLanguage(e.target.value as "ar" | "en")}><option value="ar">العربية</option><option value="en">{tx("English")}</option></select></label>
        <p className="muted small">{tx("Country and business description are required.")}</p>
        <div className="grid-2">
          <label>{tx("Who are your customers?")}<input value={audience} onChange={(e) => setAudience(e.target.value)} maxLength={500} placeholder={tx("e.g. students, remote workers")} /></label>
          <label>{tx("How should your brand sound?")}<input value={tone} onChange={(e) => setTone(e.target.value)} maxLength={300} placeholder={tx("e.g. warm, playful")} /></label>
        </div>
        <label>{tx("Anything else the AI should know? (optional)")}<textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} rows={2} /></label>
        <p className="muted small">{tx("The AI interview uses this, so it only asks about what is missing.")}</p>
        {error && <p role="alert" className="error">{error}</p>}
        <button disabled={busy}>{busy ? tx("Saving...") : tx("Register business")}</button>
      </form>
    </>
  );
}
