import { useState, type FormEvent } from "react";
import type { Business } from "@aou/shared";
import { api } from "../api";
import { useAction } from "../hooks";
import { Empty, Icon, Loading, PageTitle } from "../ui";

export function BusinessList({ businesses, onOpen, onCreated }: { businesses: Business[] | null; onOpen: (b: Business) => void; onCreated: (b: Business) => void }) {
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [description, setDescription] = useState("");
  const { busy, error, run } = useAction();

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const b = await run(() => api.createBusiness({ name, industry, ...(description ? { description } : {}) }));
    if (b) onCreated(b);
  };

  return (
    <>
      <PageTitle title="Your businesses" sub="Pick a business to continue, or register a new one." />
      {businesses === null ? <Loading rows={2} /> : businesses.length === 0 ? (
        <Empty icon="plus" title="No business yet">Register your first business below. The AI will interview you and build your marketing plan.</Empty>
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
        <div className="card-head"><h3>Register a business</h3></div>
        <div className="grid-2">
          <label>Business name<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} /></label>
          <label>Industry<input value={industry} onChange={(e) => setIndustry(e.target.value)} required maxLength={80} placeholder="e.g. coffee shop, fashion, dental clinic" /></label>
        </div>
        <label>What do you do? (optional)<textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={3} /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button disabled={busy}>{busy ? "Saving..." : "Register business"}</button>
      </form>
    </>
  );
}
