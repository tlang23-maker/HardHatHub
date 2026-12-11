"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type Job = {
  id: string; posted_by: string; title: string; company_name: string; trade: string | null;
  location: string; employment_type: string; pay_range: string | null; description: string;
  contact_email: string; apply_url: string | null; status: string; created_at: string;
  profiles?: { full_name?: string } | { full_name?: string }[] | null;
};
type Application = { id: string; job_id: string; applicant_id: string; message: string; created_at: string; profiles?: { full_name?: string; trade?: string; company?: string } | null };
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
let supabase: SupabaseClient | null = null;
function db() {
  if (!url || !key) throw new Error("Supabase is not configured. Check the project environment variables.");
  if (!supabase) supabase = createClient(url, key);
  return supabase;
}
const types = ["Full-time", "Part-time", "Contract", "Temporary", "Internship", "Apprenticeship"];
const dateLabel = (value: string) => new Date(value).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
const normalize = (value: Job) => ({ ...value, profiles: Array.isArray(value.profiles) ? value.profiles[0] || null : value.profiles });

export default function JobsPage() {
  const [user, setUser] = useState<any>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("All types");
  const [tradeFilter, setTradeFilter] = useState("");
  const [showPost, setShowPost] = useState(false);
  const [showMine, setShowMine] = useState(false);
  const [applyingTo, setApplyingTo] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [form, setForm] = useState({ title: "", company_name: "", trade: "", location: "", employment_type: "Full-time", pay_range: "", description: "", contact_email: "", apply_url: "" });

  const load = useCallback(async (uid?: string) => {
    const { data, error } = await db().from("jobs")
      .select("id,posted_by,title,company_name,trade,location,employment_type,pay_range,description,contact_email,apply_url,status,created_at,profiles:profiles!jobs_posted_by_fkey(full_name)")
      .order("created_at", { ascending: false });
    if (error) throw error;
    setJobs(((data || []) as Job[]).map(normalize));
    if (uid) {
      const { data: mine, error: appError } = await db().from("job_applications")
        .select("id,job_id,applicant_id,message,created_at,profiles:profiles!job_applications_applicant_id_fkey(full_name,trade,company)")
        .in("job_id", ((data || []) as Job[]).filter(j => j.posted_by === uid).map(j => j.id).length ? ((data || []) as Job[]).filter(j => j.posted_by === uid).map(j => j.id) : ["00000000-0000-0000-0000-000000000000"])
        .order("created_at", { ascending: false });
      if (appError) throw appError;
      setApplications((mine || []) as Application[]);
    } else setApplications([]);
  }, []);

  useEffect(() => {
    let alive = true;
    const init = async () => {
      try {
        const { data } = await db().auth.getSession();
        if (!alive) return;
        const current = data.session?.user || null;
        setUser(current);
        await load(current?.id);
      } catch (e: any) { if (alive) setError(e.message || "Could not load the job board."); }
      finally { if (alive) setLoading(false); }
    };
    init();
    const { data: listener } = db().auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null);
      load(session?.user?.id).catch((e: any) => setError(e.message));
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, [load]);

  const visibleJobs = useMemo(() => jobs.filter(job => {
    const q = search.trim().toLowerCase();
    const matchesText = !q || [job.title, job.company_name, job.trade, job.location, job.description].some(v => (v || "").toLowerCase().includes(q));
    return matchesText && (typeFilter === "All types" || job.employment_type === typeFilter)
      && (!tradeFilter || (job.trade || "").toLowerCase().includes(tradeFilter.toLowerCase()))
      && (!showMine || job.posted_by === user?.id);
  }), [jobs, search, typeFilter, tradeFilter, showMine, user]);

  const update = (field: keyof typeof form, value: string) => setForm(old => ({ ...old, [field]: value }));
  const publishJob = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) { setError("Sign in to post a job."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const { error } = await db().from("jobs").insert({ ...form, posted_by: user.id, title: form.title.trim(), company_name: form.company_name.trim(), location: form.location.trim(), description: form.description.trim(), contact_email: form.contact_email.trim(), trade: form.trade.trim() || null, pay_range: form.pay_range.trim() || null, apply_url: form.apply_url.trim() || null });
      if (error) throw error;
      setForm({ title: "", company_name: "", trade: "", location: "", employment_type: "Full-time", pay_range: "", description: "", contact_email: "", apply_url: "" });
      setShowPost(false); setNotice("Your job listing is live."); await load(user.id);
    } catch (e: any) { setError(e.message || "Could not publish this job."); }
    finally { setBusy(false); }
  };

  const apply = async (jobId: string) => {
    if (!user) { setError("Create an account or sign in before applying."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const { error } = await db().from("job_applications").insert({ job_id: jobId, applicant_id: user.id, message: message.trim() });
      if (error) throw error;
      setApplyingTo(null); setMessage(""); setNotice("Your application was sent to the job poster."); await load(user.id);
    } catch (e: any) { setError(e.code === "23505" ? "You've already applied to this job." : e.message || "Could not submit your application."); }
    finally { setBusy(false); }
  };

  const closeJob = async (job: Job) => {
    const { error } = await db().from("jobs").update({ status: "closed" }).eq("id", job.id).eq("posted_by", user.id);
    if (error) setError(error.message); else { setNotice("Listing closed."); await load(user.id); }
  };

  return <main style={{ minHeight: "100vh", background: "#f3f5f7", color: "#18232e", fontFamily: "Arial, sans-serif" }}>
    <header style={{ background: "#17232e", color: "white", borderBottom: "4px solid #f28c28", padding: "15px max(20px, calc((100vw - 1120px)/2)", display: "flex", alignItems: "center", gap: 24, flexWrap: "wrap" }}>
      <Link href="/" style={{ fontSize: 22, fontWeight: 900 }}>HARDHAT<span style={{ color: "#f28c28" }}>HUB</span></Link>
      <nav style={{ display: "flex", gap: 18, fontSize: 14 }}><Link href="/">Feed</Link><Link href="/videos">Videos</Link><Link href="/jobs" style={{ color: "#ffbd79" }}>Jobs</Link><Link href="/communities">Communities</Link><Link href="/profile">Profile</Link></nav>
      <span style={{ marginLeft: "auto", fontSize: 13, color: "#d6dde3" }}>{user ? "Signed in" : "Open to everyone"}</span>
    </header>
    <div style={{ maxWidth: 1120, margin: "30px auto", padding: "0 18px" }}>
      <section style={{ background: "linear-gradient(120deg,#17232e,#344b5d)", color: "white", borderRadius: 14, padding: "28px 30px", marginBottom: 22 }}>
        <div style={{ color: "#ffbd79", fontSize: 11, fontWeight: 800, letterSpacing: 1.5 }}>HARDHATHUB CAREERS</div>
        <h1 style={{ fontSize: 32, margin: "8px 0" }}>Find your next opportunity.</h1>
        <p style={{ color: "#d4dde4", lineHeight: 1.6, maxWidth: 650, margin: 0 }}>Construction jobs, internships, apprenticeships, and field opportunities—posted by people across the industry.</p>
      </section>
      {error && <div role="alert" style={alert}>{error}</div>}
      {notice && <div role="status" style={{ ...alert, background: "#e8f5ec", color: "#17683a" }}>{notice}</div>}
      <section style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 18 }}>
        <input aria-label="Search jobs" placeholder="Search title, company, trade, or location" value={search} onChange={e => setSearch(e.target.value)} style={{ ...field, flex: "1 1 260px" }} />
        <select aria-label="Employment type" value={typeFilter} onChange={e => setTypeFilter(e.target.value)} style={{ ...field, flex: "0 1 180px" }}><option>All types</option>{types.map(t => <option key={t}>{t}</option>)}</select>
        <input aria-label="Filter by trade" placeholder="Filter by trade" value={tradeFilter} onChange={e => setTradeFilter(e.target.value)} style={{ ...field, flex: "0 1 180px" }} />
        <button onClick={() => { setShowMine(false); setShowPost(v => !v); }} style={primary}>{showPost ? "Cancel" : "+ Post a job"}</button>
      </section>
      {showPost && <section style={card}><h2 style={{ marginTop: 0 }}>Create a job listing</h2>{!user ? <p>Sign in through the <Link href="/profile" style={link}>profile page</Link> to post a job.</p> : <form onSubmit={publishJob}>
        <div style={twoCol}><Field label="Job title" value={form.title} onChange={v => update("title", v)} placeholder="e.g. Assistant Project Manager" required /><Field label="Company" value={form.company_name} onChange={v => update("company_name", v)} placeholder="Company name" required /></div>
        <div style={twoCol}><Field label="Trade / role" value={form.trade} onChange={v => update("trade", v)} placeholder="e.g. Concrete, Electrical, Project Engineer" /><Field label="Location" value={form.location} onChange={v => update("location", v)} placeholder="City, State" required /></div>
        <div style={twoCol}><label style={label}>Employment type<select value={form.employment_type} onChange={e => update("employment_type", e.target.value)} style={field}>{types.map(t => <option key={t}>{t}</option>)}</select></label><Field label="Pay range (optional)" value={form.pay_range} onChange={v => update("pay_range", v)} placeholder="e.g. $22–$28/hr or $75k–$90k" /></div>
        <label style={label}>Job description<textarea required minLength={20} maxLength={5000} value={form.description} onChange={e => update("description", e.target.value)} placeholder="Describe responsibilities, qualifications, schedule, and what makes this opportunity worth considering." style={{ ...field, minHeight: 130, resize: "vertical" }} /></label>
        <div style={twoCol}><Field label="Contact email" value={form.contact_email} onChange={v => update("contact_email", v)} type="email" placeholder="hiring@company.com" required /><Field label="External application link (optional)" value={form.apply_url} onChange={v => update("apply_url", v)} type="url" placeholder="https://…" /></div>
        <button disabled={busy} style={primary}>{busy ? "Publishing…" : "Publish job"}</button>
      </form>}</section>}
      {user && <div style={{ display: "flex", gap: 9, marginBottom: 15 }}><button onClick={() => setShowMine(false)} style={showMine ? secondary : tabButton}>All jobs</button><button onClick={() => setShowMine(true)} style={showMine ? tabButton : secondary}>My listings</button></div>}
      {loading ? <section style={card}>Loading opportunities…</section> : visibleJobs.length === 0 ? <section style={{ ...card, textAlign: "center", padding: 42 }}><h3>No matching jobs yet</h3><p style={{ color: "#71808a" }}>Try a different search, or be the first to post an opportunity.</p></section> : visibleJobs.map(job => {
        const mine = job.posted_by === user?.id;
        const applicants = applications.filter(a => a.job_id === job.id);
        return <article key={job.id} style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
            <div><div style={{ color: "#a65b16", fontWeight: 800, fontSize: 12 }}>{job.company_name}</div><h2 style={{ margin: "5px 0", fontSize: 22 }}>{job.title}</h2><div style={{ color: "#65737e", fontSize: 13 }}>{[job.location, job.trade, job.employment_type].filter(Boolean).join(" · ")}</div></div>
            {job.pay_range && <strong style={{ color: "#263847", alignSelf: "center" }}>{job.pay_range}</strong>}
          </div>
          <p style={{ lineHeight: 1.65, whiteSpace: "pre-wrap" }}>{job.description}</p>
          <div style={{ borderTop: "1px solid #edf0f2", paddingTop: 13, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", fontSize: 12, color: "#75818b" }}>
            <span>Posted {dateLabel(job.created_at)} by {job.profiles?.full_name || "HardHatHub member"}</span>
            {mine ? <><strong>{applicants.length} application{applicants.length === 1 ? "" : "s"}</strong>{job.status === "open" && <button onClick={() => closeJob(job)} style={secondary}>Close listing</button>}</> : job.status === "open" && <button onClick={() => { setApplyingTo(applyingTo === job.id ? null : job.id); setMessage(""); }} style={primary}>Apply / contact</button>}
            {job.apply_url && <a href={job.apply_url} target="_blank" rel="noreferrer" style={link}>External application ↗</a>}
            <a href={"mailto:" + job.contact_email} style={link}>Contact employer</a>
          </div>
          {applyingTo === job.id && !mine && <div style={{ marginTop: 15, padding: 15, background: "#f7f9fa", borderRadius: 9 }}>
            {!user ? <p>Sign in on your <Link href="/profile" style={link}>profile page</Link> before applying.</p> : <><label style={label}>Message to the employer<textarea minLength={10} maxLength={2000} value={message} onChange={e => setMessage(e.target.value)} placeholder="Introduce yourself and explain why you're interested…" style={{ ...field, minHeight: 95 }} /></label><button disabled={busy || message.trim().length < 10} onClick={() => apply(job.id)} style={primary}>{busy ? "Sending…" : "Send application"}</button></>}
          </div>}
          {mine && applicants.length > 0 && <div style={{ marginTop: 14, padding: 14, background: "#f7f9fa", borderRadius: 9 }}><strong>Applicants</strong>{applicants.map(a => <div key={a.id} style={{ borderTop: "1px solid #e5eaed", marginTop: 9, paddingTop: 9 }}><b>{a.profiles?.full_name || "Member"}</b><div style={{ color: "#75818b", fontSize: 12 }}>{[a.profiles?.trade, a.profiles?.company].filter(Boolean).join(" · ")}</div><p style={{ margin: "7px 0", whiteSpace: "pre-wrap" }}>{a.message}</p><small style={{ color: "#75818b" }}>{dateLabel(a.created_at)}</small></div>)}</div>}
        </article>;
      })}
      <p style={{ textAlign: "center", color: "#87929b", fontSize: 12, padding: 20 }}>HardHatHub · Connecting every part of construction.</p>
    </div>
  </main>;
}

function Field({ label: title, value, onChange, placeholder, type = "text", required = false }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string; required?: boolean }) {
  return <label style={label}>{title}<input required={required} type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} style={field} /></label>;
}
const field: React.CSSProperties = { width: "100%", border: "1px solid #d7dfe4", borderRadius: 7, padding: "11px 12px", marginTop: 6, marginBottom: 13, background: "white", color: "#18232e" };
const label: React.CSSProperties = { display: "block", fontSize: 12, fontWeight: 800, color: "#52616d", marginBottom: 8 };
const card: React.CSSProperties = { background: "white", border: "1px solid #e1e6e9", borderRadius: 12, padding: 19, marginBottom: 14 };
const primary: React.CSSProperties = { background: "#f28c28", color: "#17232e", border: 0, borderRadius: 7, padding: "11px 16px", fontWeight: 800, cursor: "pointer" };
const secondary: React.CSSProperties = { background: "white", color: "#344452", border: "1px solid #d6dde2", borderRadius: 7, padding: "9px 13px", fontWeight: 700, cursor: "pointer" };
const tabButton: React.CSSProperties = { ...secondary, background: "#263847", color: "white", borderColor: "#263847" };
const alert: React.CSSProperties = { padding: "11px 13px", borderRadius: 7, background: "#fff2df", color: "#8a4c0b", fontSize: 13, margin: "10px 0 15px" };
const link: React.CSSProperties = { color: "#a65b16", fontWeight: 800, textDecoration: "none" };
const twoCol: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: 12 };
