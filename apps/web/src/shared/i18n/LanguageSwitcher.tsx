import { setLocale, useI18n, type Locale } from "./index";

export function LanguageSwitcher() {
  const { locale, tx } = useI18n();
  return <label className="language-switcher"><span>{tx("Language")}</span>
    <select aria-label={tx("Interface language")} value={locale} onChange={(event) => setLocale(event.target.value as Locale)}>
      <option value="ar">العربية</option><option value="en">English</option>
    </select>
  </label>;
}
