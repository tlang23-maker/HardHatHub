"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type Profile = { id: string; full_name: string; trade?: string | null; company?: string | null; location?: string | null };
type Message = { id: string; sender_id: string; recipient_id: string; body: string; created_at: string; read_at: string | null; sender?: Profile | null; recipient?: Profile | null };
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
let client: SupabaseClient | null = null;
function db() {
  if (!url || !key) throw new Error("Supabase environment variables are missing.");
  if (!client) client = createClient(url, key);
  return client;
}
const initials = (name: string) => name.split(/\\s+/).map(x => x[0] || "").join("").slice(0, 2).toUpperCase() || "HM";
const time = (value: string) => new Date(value).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default function MessagesPage() {
  const [user, setUser] = useState<any>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [people, setPeople] = useState<Profile[]>([]);
  const [activeId, setActiveId] = useState("");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadMessages = useCallback(async (uid: string) => {
    const { data, error } = await db().from("direct_messages")
      .select("id,sender_id,recipient_id,body,created_at,read_at,sender:profiles!direct_messages_sender_id_fkey(id,full_name,trade,company,location),recipient:profiles!direct_messages_recipient_id_fkey(id,full_name,trade,company,location)")
      .or(`sender_id.eq.${uid},recipient_id.eq.${uid}`)
      .order("created_at", { ascending: true }).limit(500);
    if (error) throw error;
    const rows = ((data || []) as any[]).map(m => ({ ...m, sender: Array.isArray(m.sender) ? m.sender[0] : m.sender, recipient: Array.isArray(m.recipient) ? m.recipient[0] : m.recipient })) as Message[];
    setMessages(rows);
    const unread = rows.filter(m => m.recipient_id === uid && !m.read_at).map(m => m.id);
    if (unread.length) {
      const { error: readError } = await db().from("direct_messages").update({ read_at: new Date().toISOString() }).in("id", unread);
      if (readError) console.warn("Could not mark messages read", readError.message);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    let subscription: any;
    const init = async () => {
      try {
        const { data } = await db().auth.getSession();
        if (!alive) return;
        const current = data.session?.user || null;
        setUser(current);
        if (current) {
          await loadMessages(current.id);
          subscription = db().auth.onAuthStateChange((_event, session) => {
            setUser(session?.user || null);
          }).data.subscription;
        }
      } catch (e: any) { setError(e.message || "Could not load messages."); }
      finally { if (alive) setLoading(false); }
    };
    init();
    return () => { alive = false; subscription?.unsubscribe(); };
  }, [loadMessages]);

  useEffect(() => {
    if (!user) return;
    const target = new URLSearchParams(window.location.search).get("to");
    if (!target) return;
    (async () => { const { data, error } = await db().from("profiles").select("id,full_name,trade,company,location").eq("id", target).maybeSingle(); if (error) { setError(error.message); return; } if (data && data.id !== user.id) { setPeople([data as Profile]); setActiveId(data.id); } })();
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const timer = setInterval(() => loadMessages(user.id).catch((e: any) => setError(e.message)), 6000);
    return () => clearInterval(timer);
  }, [user, loadMessages]);

  const conversations = useMemo(() => {
    const map = new Map<string, { person: Profile; latest: Message; unread: number }>();
    for (const message of messages) {
      const otherId = message.sender_id === user?.id ? message.recipient_id : message.sender_id;
      const person = message.sender_id === user?.id ? message.recipient : message.sender;
      if (!person) continue;
      const current = map.get(otherId);
      map.set(otherId, { person, latest: message, unread: (current?.unread || 0) + (message.recipient_id === user?.id && !message.read_at ? 1 : 0) });
    }
    return [...map.entries()].map(([id, value]) => ({ id, ...value })).sort((a, b) => b.latest.created_at.localeCompare(a.latest.created_at));
  }, [messages, user]);

  const activePerson = conversations.find(c => c.id === activeId)?.person || people.find(p => p.id === activeId) || null;
  const thread = messages.filter(m => activePerson && ((m.sender_id === user?.id && m.recipient_id === activePerson.id) || (m.sender_id === activePerson.id && m.recipient_id === user?.id)));

  const searchPeople = async (value: string) => {
    setSearch(value);
    if (value.trim().length < 2 || !user) { setPeople([]); return; }
    const { data, error } = await db().from("profiles").select("id,full_name,trade,company,location")
      .ilike("full_name", `%${value.trim().replace(/[%_]/g, "")}%`).neq("id", user.id).limit(12);
    if (error) { setError(error.message); return; }
    setPeople((data || []) as Profile[]);
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activePerson || !draft.trim()) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { error } = await db().from("direct_messages").insert({ sender_id: user.id, recipient_id: activePerson.id, body: draft.trim() });
      if (error) throw error;
      setDraft("");
      await loadMessages(user.id);
      setNotice("Message sent.");
    } catch (e: any) { setError(e.message || "Could not send message."); }
    finally { setBusy(false); }
  };

  return <main style={{ maxWidth: 1120, margin: "0 auto", padding: "20px 16px 50px", color: "#18232e" }}>
    <header style={{ background: "#17232e", color: "white", padding: "14px 20px", borderRadius: 12, display: "flex", alignItems: "center", gap: 22, flexWrap: "wrap", marginBottom: 18 }}>
      <a href="/" style={{ fontWeight: 900, fontSize: 22, letterSpacing: ".5px" }}>HAMMER</a>
      <nav style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 13, color: "#d6dde3" }}>
        <a href="/">Feed</a><a href="/videos">Videos</a><a href="/jobs">Jobs</a><a href="/communities">Communities</a><a href="/profile">Profile</a><a href="/messages" style={{ color: "#ffbd79", fontWeight: 800 }}>Messages</a>
      </nav>
    </header>
    <div style={{ marginBottom: 16 }}><h1 style={{ margin: "0 0 5px", fontSize: 27 }}>Messages</h1><p style={{ margin: 0, color: "#697781", fontSize: 14 }}>Build professional relationships through direct conversations.</p></div>
    {error && <div style={{ padding: 11, background: "#fff0df", color: "#8a4c0b", borderRadius: 8, marginBottom: 12 }}>{error}</div>}
    {notice && <div style={{ padding: 11, background: "#e9f7ee", color: "#17683a", borderRadius: 8, marginBottom: 12 }}>{notice}</div>}
    {!user && !loading ? <section style={{ background: "white", border: "1px solid #e1e6e9", borderRadius: 12, padding: 28, textAlign: "center" }}><h2>Sign in to view your messages</h2><p style={{ color: "#697781" }}>Your conversations are private to you and the people you message.</p><a href="/#auth" style={{ display: "inline-block", background: "#f28c28", padding: "10px 16px", borderRadius: 7, fontWeight: 800 }}>Sign in to Hammer</a></section> :
    <section style={{ display: "grid", gridTemplateColumns: "minmax(260px, 340px) minmax(0,1fr)", minHeight: 570, background: "white", border: "1px solid #e1e6e9", borderRadius: 12, overflow: "hidden" }}>
      <aside style={{ borderRight: "1px solid #e7ecef", padding: 15 }}>
        <h2 style={{ fontSize: 17, margin: "2px 0 12px" }}>Your conversations</h2>
        <input value={search} onChange={e => searchPeople(e.target.value)} placeholder="Find someone to message…" style={{ width: "100%", padding: 10, border: "1px solid #d7dfe4", borderRadius: 7, marginBottom: 10 }} />
        {people.map(p => <button key={p.id} onClick={() => { setActiveId(p.id); setPeople([]); setSearch(""); }} style={{ width: "100%", border: 0, background: "#fff8f0", padding: 10, borderRadius: 8, textAlign: "left", display: "flex", gap: 10, marginBottom: 6, cursor: "pointer" }}>
          <span style={{ width: 36, height: 36, borderRadius: "50%", background: "#263847", color: "white", display: "grid", placeItems: "center", fontWeight: 800 }}>{initials(p.full_name || "HM")}</span><span><strong>{p.full_name}</strong><small style={{ display: "block", color: "#75818b" }}>{[p.trade, p.company].filter(Boolean).join(" · ") || "Hammer member"}</small></span>
        </button>)}
        {conversations.map(c => <button key={c.id} onClick={() => setActiveId(c.id)} style={{ width: "100%", border: 0, borderRadius: 8, background: activeId === c.id ? "#fff0df" : "white", padding: 10, textAlign: "left", display: "flex", gap: 10, marginBottom: 5, cursor: "pointer" }}>
          <span style={{ width: 38, height: 38, borderRadius: "50%", background: "#263847", color: "white", display: "grid", placeItems: "center", fontWeight: 800, flexShrink: 0 }}>{initials(c.person.full_name || "HM")}</span>
          <span style={{ minWidth: 0, flex: 1 }}><strong style={{ fontSize: 13 }}>{c.person.full_name}</strong><small style={{ display: "block", color: "#75818b", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.latest.body}</small></span>
          {c.unread > 0 && <span style={{ background: "#f28c28", color: "#17232e", borderRadius: 20, padding: "2px 7px", fontSize: 11, fontWeight: 900 }}>{c.unread}</span>}
        </button>)}
        {!conversations.length && !people.length && <p style={{ color: "#75818b", fontSize: 13, lineHeight: 1.5 }}>{loading ? "Loading conversations…" : "No conversations yet. Search for a member above to start one."}</p>}
      </aside>
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        {activePerson ? <>
          <div style={{ padding: "14px 18px", borderBottom: "1px solid #e7ecef" }}><strong>{activePerson.full_name}</strong><div style={{ color: "#75818b", fontSize: 12 }}>{[activePerson.trade, activePerson.company, activePerson.location].filter(Boolean).join(" · ")}</div></div>
          <div style={{ flex: 1, padding: 18, overflowY: "auto", minHeight: 390, display: "flex", flexDirection: "column", gap: 10 }}>
            {thread.length ? thread.map(m => <div key={m.id} style={{ alignSelf: m.sender_id === user.id ? "flex-end" : "flex-start", maxWidth: "78%", background: m.sender_id === user.id ? "#fff0df" : "#f1f4f6", padding: "10px 13px", borderRadius: 12 }}>
              <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.45 }}>{m.body}</div><small style={{ color: "#75818b", display: "block", marginTop: 5 }}>{time(m.created_at)}{m.sender_id === user.id && m.read_at ? " · Read" : ""}</small>
            </div>) : <div style={{ margin: "auto", textAlign: "center", color: "#75818b" }}>Start the conversation with {activePerson.full_name}.</div>}
          </div>
          <form onSubmit={send} style={{ padding: 14, borderTop: "1px solid #e7ecef", display: "flex", gap: 9 }}>
            <input value={draft} onChange={e => setDraft(e.target.value)} maxLength={5000} placeholder="Write a message…" style={{ flex: 1, minWidth: 0, padding: 11, border: "1px solid #d7dfe4", borderRadius: 8 }} />
            <button disabled={busy || !draft.trim()} style={{ border: 0, background: "#f28c28", padding: "10px 16px", borderRadius: 8, fontWeight: 800, cursor: "pointer" }}>{busy ? "Sending…" : "Send"}</button>
          </form>
        </> : <div style={{ margin: "auto", padding: 30, textAlign: "center", color: "#75818b" }}><div style={{ fontSize: 36, marginBottom: 8 }}>✉</div><strong style={{ color: "#344452" }}>Select a conversation</strong><p style={{ fontSize: 13 }}>Or search for a Hammer member to start messaging.</p></div>}
      </div>
    </section>}
    <style jsx>{`@media(max-width:650px){section[style*="grid-template-columns"]{grid-template-columns:1fr!important}section aside{border-right:0!important;border-bottom:1px solid #e7ecef!important;max-height:250px;overflow:auto}}`}</style>
  </main>;
}
