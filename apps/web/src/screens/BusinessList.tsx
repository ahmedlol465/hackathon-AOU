import { useState, type FormEvent } from "react";
import type { Business } from "@aou/shared";
import { api } from "../api";
import { useAction } from "../hooks";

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
      <h2>Your businesses</h2>
      {businesses === null ? <p className="muted">Loading...</p> : businesses.length === 0 ? <p className="muted">No business yet. Register your first one below.</p> : (
        <ul className="list">
          {businesses.map((b) => (<li key={b.id}><button className="row" onClick={() => onOpen(b)}><strong>{b.name}</strong><span className="muted">{b.industry}</span></button></li>))}
        </ul>
      )}
      <form className="card" onSubmit={create}>
        <h3>Register a business</h3>
        <label>Business name<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} /></label>
        <label>Industry<input value={industry} onChange={(e) => setIndustry(e.target.value)} required maxLength={80} placeholder="e.g. coffee shop, fashion, dental clinic" /></label>
        <label>What do you do? (optional)<textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={3} /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button disabled={busy}>{busy ? "Saving..." : "Register business"}</button>
      </form>
    </>
  );
}
