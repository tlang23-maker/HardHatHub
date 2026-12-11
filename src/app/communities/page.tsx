"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type Community = { id:string; name:string; slug:string; description:string; category:string; location:string|null; created_by:string|null; created_at:string };
type CommunityPost = { id:string; community_id:string; author_id:string; body:string; created_at:string; author_name?:string; author_trade?:string|null };
const supabaseUrl=process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
let client:SupabaseClient|null=null;
function db(){if(!supabaseUrl||!supabaseKey)throw new Error("Supabase environment variables are missing. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in Vercel.");if(!client)client=createClient(supabaseUrl,supabaseKey);return client;}
const icons:Record<string,string>={Carpentry:"⌂",Concrete:"▦",Electrical:"ϟ",Plumbing:"⌁","Project Management":"▤",Safety:"＋",General:"⚒",Regional:"⌖"};
const categories=["All","Carpentry","Concrete","Electrical","Plumbing","Project Management","Safety","General","Regional"];

export default function CommunitiesPage(){
 const [user,setUser]=useState<any>(null),[communities,setCommunities]=useState<Community[]>([]),[joined,setJoined]=useState<string[]>([]),[selected,setSelected]=useState<Community|null>(null),[posts,setPosts]=useState<CommunityPost[]>([]),[search,setSearch]=useState(""),[category,setCategory]=useState("All"),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[showCreate,setShowCreate]=useState(false),[name,setName]=useState(""),[description,setDescription]=useState(""),[newCategory,setNewCategory]=useState("General"),[location,setLocation]=useState(""),[postBody,setPostBody]=useState("");
 const loadCommunities=useCallback(async()=>{
  const {data,error}=await db().from("communities").select("id,name,slug,description,category,location,created_by,created_at").order("name");
  if(error)throw error;
  setCommunities((data||[]) as Community[]);
 },[]);
 const loadJoined=useCallback(async(uid:string)=>{
  const {data,error}=await db().from("community_memberships").select("community_id").eq("user_id",uid);
  if(error)throw error;setJoined((data||[]).map((x:any)=>x.community_id));
 },[]);
 const loadPosts=useCallback(async(communityId:string)=>{
  const {data,error}=await db().from("community_posts").select("id,community_id,author_id,body,created_at").eq("community_id",communityId).order("created_at",{ascending:false}).limit(50);
  if(error)throw error;
  const rows=(data||[]) as CommunityPost[];const ids=[...new Set(rows.map(x=>x.author_id))];
  let profiles:any[]=[];
  if(ids.length){const result=await db().from("profiles").select("id,full_name,trade").in("id",ids);if(!result.error)profiles=result.data||[];}
  const byId=new Map(profiles.map(p=>[p.id,p]));
  setPosts(rows.map(p=>({...p,author_name:byId.get(p.author_id)?.full_name||"Hammer member",author_trade:byId.get(p.author_id)?.trade||null})));
 },[]);
 useEffect(()=>{let active=true;const init=async()=>{try{const {data}=await db().auth.getSession();if(!active)return;setUser(data.session?.user||null);await loadCommunities();if(data.session?.user)await loadJoined(data.session.user.id);}catch(e:any){setError(e.message||"Could not load communities.");}finally{if(active)setLoading(false);}};init();const {data:{subscription}}=db().auth.onAuthStateChange(async(_event,session)=>{setUser(session?.user||null);if(session?.user){try{await loadJoined(session.user.id);}catch(e:any){setError(e.message);}}else setJoined([]);});return()=>{active=false;subscription.unsubscribe();};},[loadCommunities,loadJoined]);
 const filtered=useMemo(()=>communities.filter(c=>(category==="All"||c.category===category)&&[c.name,c.description,c.category,c.location||""].join(" ").toLowerCase().includes(search.toLowerCase())),[communities,category,search]);
 const selectCommunity=async(c:Community)=>{setSelected(c);setError("");setNotice("");try{await loadPosts(c.id);}catch(e:any){setError(e.message||"Could not load discussion.");}};
 const join=async(c:Community)=>{if(!user){setError("Create an account or sign in to join a community.");return;}setBusy(true);setError("");try{const {error}=await db().from("community_memberships").insert({community_id:c.id,user_id:user.id});if(error&&error.code!=="23505")throw error;await loadJoined(user.id);setNotice("You joined "+c.name+".");}catch(e:any){setError(e.message||"Could not join community.");}finally{setBusy(false);}};
 const leave=async(c:Community)=>{if(!user)return;setBusy(true);setError("");try{const {error}=await db().from("community_memberships").delete().eq("community_id",c.id).eq("user_id",user.id);if(error)throw error;await loadJoined(user.id);setNotice("You left "+c.name+".");}catch(e:any){setError(e.message||"Could not leave community.");}finally{setBusy(false);}};
 const createCommunity=async(e:any)=>{e.preventDefault();if(!user){setError("Sign in to create a community.");return;}setBusy(true);setError("");setNotice("");try{const slug=name.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")+"-"+Math.random().toString(36).slice(2,6);const {data,error}=await db().from("communities").insert({name:name.trim(),slug,description:description.trim(),category:newCategory,location:location.trim()||null,created_by:user.id}).select().single();if(error)throw error;const {error:joinError}=await db().from("community_memberships").insert({community_id:data.id,user_id:user.id,role:"admin"});if(joinError)throw joinError;await loadCommunities();await loadJoined(user.id);setShowCreate(false);setName("");setDescription("");setLocation("");setSelected(data as Community);setPosts([]);setNotice("Your community has been created.");}catch(e:any){setError(e.message||"Could not create community.");}finally{setBusy(false);}};
 const publishPost=async(e:any)=>{e.preventDefault();if(!user){setError("Sign in to join the discussion.");return;}if(!selected||!joined.includes(selected.id)){setError("Join this community before posting.");return;}if(!postBody.trim())return;setBusy(true);setError("");try{const {error}=await db().from("community_posts").insert({community_id:selected.id,author_id:user.id,body:postBody.trim()});if(error)throw error;setPostBody("");await loadPosts(selected.id);setNotice("Your discussion post is live.");}catch(e:any){setError(e.message||"Could not publish post.");}finally{setBusy(false);}};
 const isJoined=!!selected&&joined.includes(selected.id);
 return <main style={{maxWidth:1120,margin:"28px auto",padding:"0 18px",fontFamily:"Arial,Helvetica,sans-serif",color:"#18232e"}}>
  <a className="community-back" href="/">← Back to Hammer</a>
  {selected?<><section className="community-hero"><div className="eyebrow" style={{color:"#ffbd79"}}>{selected.category}{selected.location?" · "+selected.location:""}</div><h1>{selected.name}</h1><p>{selected.description}</p><div className="community-meta"><span style={{color:"#d3dce3",fontSize:12}}>{joined.includes(selected.id)?"You're a member":"Join to take part in discussions"}</span>{isJoined?<button className="community-button secondary" disabled={busy} onClick={()=>leave(selected)}>Leave community</button>:<button className="community-button" disabled={busy} onClick={()=>join(selected)}>Join community</button>}</div></section>
   {notice&&<div className="notice success">{notice}</div>}{error&&<div className="notice">{error}</div>}
   {isJoined&&<form className="community-form" onSubmit={publishPost}><strong>Start a discussion</strong><textarea className="field" rows={3} value={postBody} onChange={e=>setPostBody(e.target.value)} placeholder="Ask a question, share a lesson, or start a conversation…" maxLength={3000}/><button className="primary" disabled={busy||!postBody.trim()}>{busy?"Posting…":"Publish discussion"}</button></form>}
   <section className="community-discussion"><h2 style={{marginTop:0,fontSize:20}}>Community discussion</h2>{posts.length?posts.map(p=><article className="community-post" key={p.id}><strong>{p.author_name}</strong><div className="muted">{p.author_trade||"Construction professional"} · {new Date(p.created_at).toLocaleString()}</div><p>{p.body}</p></article>):<div className="community-empty">No discussions yet. {isJoined?"Start the first conversation.":"Join this community to help get the conversation started."}</div>}</section>
   <button className="community-button secondary" onClick={()=>{setSelected(null);setNotice("");setError("");}}>← Browse all communities</button>
  </>:<>
   <section className="community-hero"><div className="eyebrow" style={{color:"#ffbd79"}}>HAMMER COMMUNITIES</div><h1>Find your people. Share what you know.</h1><p>Join conversations with people who work in your trade, manage similar projects, or build in your area. From the field to the office, there's a place for everyone in construction.</p></section>
   {notice&&<div className="notice success">{notice}</div>}{error&&<div className="notice">{error}</div>}
   <div className="community-toolbar"><input className="community-search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search trades, topics, or locations…"/><button className="primary" onClick={()=>setShowCreate(!showCreate)}>＋ Create community</button></div>
   {showCreate&&<form className="community-form" onSubmit={createCommunity}><h2 style={{marginTop:0,fontSize:19}}>Create a community</h2><label className="label">Community name</label><input className="field" required maxLength={70} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Utah Concrete Professionals"/><label className="label">Description</label><textarea className="field" required rows={3} maxLength={400} value={description} onChange={e=>setDescription(e.target.value)} placeholder="What will members discuss and share?"/><div className="grid2"><div><label className="label">Category</label><select className="field" value={newCategory} onChange={e=>setNewCategory(e.target.value)}>{categories.filter(x=>x!=="All").map(x=><option key={x}>{x}</option>)}</select></div><div><label className="label">Location (optional)</label><input className="field" value={location} onChange={e=>setLocation(e.target.value)} placeholder="e.g. Utah"/></div></div><div className="actions"><button className="primary" disabled={busy}>{busy?"Creating…":"Create community"}</button><button type="button" className="secondary" onClick={()=>setShowCreate(false)}>Cancel</button></div></form>}
   <div className="community-toolbar" style={{marginTop:4}}>{categories.map(c=><button key={c} className={"community-button "+(category===c?"":"secondary")} onClick={()=>setCategory(c)}>{c}</button>)}</div>
   {loading?<div className="community-empty">Loading communities…</div>:filtered.length?<div className="community-grid">{filtered.map(c=>{const member=joined.includes(c.id);return <article className="community-card" key={c.id}><div className="community-card-top"><div className="community-icon">{icons[c.category]||"⚒"}</div><span className="community-tag">{c.category}</span></div><h3>{c.name}</h3><p>{c.description}</p><div className="community-meta"><span className="muted">{c.location||"All locations"} · {member?"Joined":"Open community"}</span><button className={"community-button "+(member?"secondary":"")} disabled={busy} onClick={()=>member?selectCommunity(c):join(c)}>{member?"Open":"Join"}</button></div></article>;})}</div>:<div className="community-empty">No communities match that search. Try another term or create the first one.</div>}
  </>}
 </main>;
}
