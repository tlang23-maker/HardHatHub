"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type Profile = { id: string; full_name: string; trade?: string | null; company?: string | null; location?: string | null };
type VideoPost = { id: string; body: string; created_at: string; author_id: string; media_url: string; profiles?: Profile | null; post_likes?: { user_id: string }[] };

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
let client: SupabaseClient | null = null;
function db() {
  if (!supabaseUrl || !supabaseKey) throw new Error("Supabase is not configured. Check the Vercel environment variables.");
  if (!client) client = createClient(supabaseUrl, supabaseKey);
  return client;
}
const initials = (name: string) => name.split(/\\s+/).map((part) => part[0] || "").join("").slice(0, 2).toUpperCase() || "HH";

export default function VideoFeed() {
  const [user, setUser] = useState<any>(null);
  const [videos, setVideos] = useState<VideoPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [caption, setCaption] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadVideos = useCallback(async () => {
    try {
      const { data, error } = await db().from("posts")
        .select("id,body,created_at,author_id,media_url,profiles:profiles!posts_author_id_fkey(id,full_name,trade,company,location),post_likes(user_id)")
        .eq("media_type", "video").not("media_url", "is", null)
        .order("created_at", { ascending: false }).limit(80);
      if (error) throw error;
      setVideos(((data || []) as any[]).map((post) => ({
        ...post,
        profiles: Array.isArray(post.profiles) ? (post.profiles[0] || null) : post.profiles,
      })) as VideoPost[]);
    } catch (err: any) {
      setError(err.message || "Could not load videos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const start = async () => {
      try {
        const { data } = await db().auth.getSession();
        if (active) setUser(data.session?.user || null);
        await loadVideos();
      } catch (err: any) {
        if (active) setError(err.message || "Could not connect to HardHatHub.");
        if (active) setLoading(false);
      }
    };
    void start();
    const { data } = db().auth.onAuthStateChange((_event, session) => setUser(session?.user || null));
    return () => { active = false; data.subscription.unsubscribe(); };
  }, [loadVideos]);

  const authenticate = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      if (authMode === "signup") {
        const { data, error } = await db().auth.signUp({ email, password });
        if (error) throw error;
        if (data.session) { setUser(data.user); setNotice("Your account is ready."); }
        else setNotice("Account created. Confirm your email, then sign in.");
      } else {
        const { data, error } = await db().auth.signInWithPassword({ email, password });
        if (error) throw error;
        setUser(data.user); setNotice("You're signed in.");
      }
    } catch (err: any) { setError(err.message || "Could not sign in."); }
    finally { setBusy(false); }
  };

  const publishVideo = async () => {
    if (!user) { setError("Sign in to share a video."); return; }
    if (!file) { setError("Choose a video file first."); return; }
    if (!file.type.startsWith("video/")) { setError("Please choose a video file."); return; }
    if (file.size > 100 * 1024 * 1024) { setError("Videos must be 100 MB or smaller."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "mp4";
      const path = user.id + "/" + crypto.randomUUID() + "." + ext;
      const { error: uploadError } = await db().storage.from("post-media").upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
      const mediaUrl = db().storage.from("post-media").getPublicUrl(path).data.publicUrl;
      const { error: insertError } = await db().from("posts").insert({
        author_id: user.id, body: caption.trim(), media_url: mediaUrl, media_type: "video",
      });
      if (insertError) throw insertError;
      setCaption(""); setFile(null);
      const input = document.getElementById("video-upload") as HTMLInputElement | null;
      if (input) input.value = "";
      setNotice("Your video is live.");
      await loadVideos();
    } catch (err: any) {
      const message = err.message || "Could not upload your video.";
      setError(message.includes("post-media") || message.includes("media_type") || message.includes("media_url")
        ? "Video storage is not set up yet. Run src/supabase/media-migration.sql in your Supabase SQL Editor, then try again."
        : message);
    } finally { setBusy(false); }
  };

  const toggleLike = async (post: VideoPost) => {
    if (!user) { setError("Sign in to like videos."); return; }
    const liked = !!post.post_likes?.some((like) => like.user_id === user.id);
    const result = liked
      ? await db().from("post_likes").delete().eq("post_id", post.id).eq("user_id", user.id)
      : await db().from("post_likes").insert({ post_id: post.id, user_id: user.id });
    if (result.error) setError(result.error.message);
    else await loadVideos();
  };

  return (
    <main style={{ minHeight: "100vh", background: "#101820", color: "#f7f9fa" }}>
      <header style={{ height: 68, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 max(18px, calc((100vw - 1120px)/2))", borderBottom: "1px solid #34434e", background: "#17232e" }}>
        <a href="/" style={{ fontWeight: 950, fontSize: 22, letterSpacing: -0.6 }}>HARDHAT<span style={{ color: "#f28c28" }}>HUB</span></a>
        <nav style={{ display: "flex", gap: 18, fontSize: 13, fontWeight: 700 }}>
          <a href="/" style={{ color: "#cbd5dc" }}>Feed</a><a href="/videos" style={{ color: "#f28c28" }}>Videos</a><a href="/jobs" style={{ color: "#cbd5dc" }}>Jobs</a><a href="/communities" style={{ color: "#cbd5dc" }}>Communities</a>
        </nav>
        {user ? <button onClick={() => void db().auth.signOut()} style={buttonStyle("dark")}>Sign out</button> : <span style={{ fontSize: 12, color: "#aab6bf" }}>Construction, in motion.</span>}
      </header>

      <section style={{ maxWidth: 1120, margin: "0 auto", padding: "24px 18px 16px" }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "end", justifyContent: "space-between", gap: 12 }}>
          <div><div style={{ color: "#f28c28", fontSize: 10, fontWeight: 900, letterSpacing: 2 }}>FROM THE FIELD</div><h1 style={{ margin: "5px 0", fontSize: 30 }}>Construction videos</h1><p style={{ margin: 0, color: "#aab6bf", fontSize: 14 }}>Trade tips, jobsite walkthroughs, project progress, and lessons from the people doing the work.</p></div>
          <a href="/" style={{ color: "#f6b36c", fontSize: 13, fontWeight: 800 }}>← Back to the network</a>
        </div>

        {user && <section style={{ marginTop: 18, padding: 15, border: "1px solid #34434e", borderRadius: 12, background: "#1a2935" }}>
          <strong style={{ display: "block", marginBottom: 10 }}>Share a video with the industry</strong>
          <textarea value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="What are we looking at? Add a tip, trade, project, or story…" rows={2} style={{ width: "100%", padding: 11, borderRadius: 8, border: "1px solid #45545f", background: "#101820", color: "white", resize: "vertical" }} />
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginTop: 10 }}>
            <input id="video-upload" type="file" accept="video/mp4,video/webm,video/quicktime,video/*" onChange={(e) => setFile(e.target.files?.[0] || null)} style={{ maxWidth: "100%", fontSize: 12, color: "#cbd5dc" }} />
            {file && <span style={{ fontSize: 12, color: "#aab6bf" }}>{file.name}</span>}
            <button disabled={busy} onClick={() => void publishVideo()} style={{ ...buttonStyle("orange"), marginLeft: "auto", opacity: busy ? 0.6 : 1 }}>{busy ? "Uploading…" : "Publish video"}</button>
          </div>
          <p style={{ color: "#8998a3", fontSize: 11, margin: "8px 0 0" }}>MP4, WebM, or QuickTime · Up to 100 MB</p>
        </section>}

        {error && <div role="alert" style={{ marginTop: 12, padding: 11, borderRadius: 8, background: "#512b24", color: "#ffd5c9", fontSize: 13 }}>{error}</div>}
        {notice && <div style={{ marginTop: 12, padding: 11, borderRadius: 8, background: "#1d4535", color: "#b9f0d0", fontSize: 13 }}>{notice}</div>}
        {!user && <section style={{ marginTop: 18, padding: 15, border: "1px solid #34434e", borderRadius: 12, background: "#1a2935" }}>
          <strong>{authMode === "signin" ? "Sign in to share and like videos" : "Create your HardHatHub account"}</strong>
          <form onSubmit={authenticate} style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" style={authInput} />
            <input required minLength={6} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" style={authInput} />
            <button disabled={busy} style={buttonStyle("orange")}>{busy ? "Please wait…" : authMode === "signin" ? "Sign in" : "Create account"}</button>
          </form>
          <button onClick={() => setAuthMode(authMode === "signin" ? "signup" : "signin")} style={{ border: 0, background: "none", color: "#f6b36c", padding: "10px 0 0", cursor: "pointer", fontSize: 12 }}>{authMode === "signin" ? "Need an account? Sign up" : "Already a member? Sign in"}</button>
        </section>}
      </section>

      <section aria-label="Video feed" style={{ maxWidth: 1120, margin: "0 auto", padding: "0 18px 35px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 280px", gap: 20, alignItems: "start" }}>
          <div style={{ height: "min(74vh, 760px)", minHeight: 480, overflowY: "auto", overscrollBehavior: "contain", scrollSnapType: "y mandatory", borderRadius: 14, background: "#080d11", border: "1px solid #34434e" }}>
            {loading ? <div style={{ padding: 40, textAlign: "center", color: "#aab6bf" }}>Loading videos…</div> : videos.length ? videos.map((video) => {
              const name = video.profiles?.full_name || "HardHatHub member";
              const liked = !!video.post_likes?.some((like) => like.user_id === user?.id);
              return <article key={video.id} style={{ position: "relative", height: "100%", minHeight: 480, scrollSnapAlign: "start", background: "#080d11", display: "grid", placeItems: "center", borderBottom: "1px solid #34434e" }}>
                <video src={video.media_url} controls playsInline preload="metadata" style={{ width: "100%", height: "100%", maxHeight: "100%", objectFit: "contain", background: "#080d11" }} />
                <div style={{ position: "absolute", left: 18, right: 84, bottom: 18, pointerEvents: "none", textShadow: "0 1px 8px #000" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 8 }}><span style={{ width: 34, height: 34, borderRadius: "50%", background: "#f28c28", color: "#17232e", display: "grid", placeItems: "center", fontWeight: 900, textShadow: "none" }}>{initials(name)}</span><div><strong style={{ fontSize: 13 }}>{name}</strong><div style={{ fontSize: 11, color: "#d2dbe1" }}>{[video.profiles?.trade, video.profiles?.company, video.profiles?.location].filter(Boolean).join(" · ") || "Construction community"}</div></div></div>
                  {video.body && <p style={{ margin: 0, fontSize: 14, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>{video.body}</p>}
                </div>
                <button aria-label={liked ? "Unlike video" : "Like video"} onClick={() => void toggleLike(video)} style={{ position: "absolute", right: 18, bottom: 24, border: "1px solid #ffffff55", borderRadius: 24, background: "#17232ecc", color: liked ? "#ff7777" : "white", padding: "11px 13px", fontWeight: 800 }}>♥<br /><span style={{ fontSize: 11 }}>{video.post_likes?.length || 0}</span></button>
              </article>;
            }) : <div style={{ padding: "70px 24px", textAlign: "center", color: "#aab6bf" }}><div style={{ fontSize: 42, marginBottom: 12 }}>▶</div><h2 style={{ color: "white", margin: "0 0 8px" }}>The feed is ready for its first video.</h2><p style={{ lineHeight: 1.6, maxWidth: 420, margin: "0 auto 18px" }}>Share a quick trade tip, a project walkthrough, a before-and-after, or something your crew is proud of.</p>{user ? <span style={{ color: "#f6b36c", fontWeight: 800 }}>Use the upload panel above to post the first video.</span> : <span>Sign in above to share the first video.</span>}</div>}
          </div>
          <aside style={{ position: "sticky", top: 20, padding: 18, border: "1px solid #34434e", borderRadius: 12, background: "#1a2935" }}>
            <div style={{ color: "#f28c28", fontSize: 10, fontWeight: 900, letterSpacing: 1.5 }}>THE HARDHATHUB VIDEO FEED</div>
            <h2 style={{ fontSize: 20, margin: "8px 0" }}>Real work. Real people.</h2>
            <p style={{ color: "#aab6bf", fontSize: 13, lineHeight: 1.6 }}>A place for every trade and every role to show what they know, share what they build, and learn from the people around them.</p>
            <div style={{ borderTop: "1px solid #34434e", paddingTop: 12, color: "#cbd5dc", fontSize: 12, lineHeight: 1.8 }}>• Field techniques and safety tips<br />• Project progress and walkthroughs<br />• Equipment and tool demonstrations<br />• Career advice and trade knowledge</div>
            <a href="/jobs" style={{ display: "inline-block", marginTop: 16, color: "#f6b36c", fontWeight: 800, fontSize: 12 }}>Explore construction jobs →</a>
          </aside>
        </div>
      </section>
      <style jsx>{`@media(max-width:760px){section[aria-label="Video feed"]>div{grid-template-columns:minmax(0,1fr)!important}section[aria-label="Video feed"] aside{display:none}section[aria-label="Video feed"]>div>div{height:68vh!important;min-height:420px!important}}`}</style>
    </main>
  );
}

const authInput: React.CSSProperties = { flex: "1 1 180px", minWidth: 0, padding: 10, border: "1px solid #45545f", borderRadius: 7, background: "#101820", color: "white" };
function buttonStyle(kind: "orange" | "dark"): React.CSSProperties {
  return { border: kind === "dark" ? "1px solid #45545f" : 0, borderRadius: 7, padding: "10px 15px", background: kind === "dark" ? "#223342" : "#f28c28", color: kind === "dark" ? "#fff" : "#17232e", fontWeight: 800, cursor: "pointer" };
}
