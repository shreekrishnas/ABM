"use client";
// The client Vega works on. Choosing one switches straight away; the Switch button is only for
// browsers without JavaScript.
export function ClientPick({ clients, current }: { clients: { id: string; name: string }[]; current: string }) {
  return (
    <form className="jv-client" action="/vega">
      <label htmlFor="jv-c" className="muted text-xs">Client</label>
      <select id="jv-c" name="c" defaultValue={current} className="glass-select" onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <noscript><button className="btn btn-secondary btn-sm" type="submit">Switch</button></noscript>
    </form>
  );
}
