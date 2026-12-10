"use strict";

/* =========================================================
   PIPZONE ADMIN — SUPPORT REQUESTS
   Table: support_requests   Bucket: support-attachments (private)
========================================================= */

/* ---- 1. SUPABASE CONFIG -----------------------------------
   Yahan wahi URL aur anon key paste karein jo client-feed.js /
   announcements.js mein hai. Service-role key kabhi nahi.      */
const SUPABASE_URL="https://nzasmkplxzirnqeteclv.supabase.co";
const SUPABASE_ANON_KEY='sb_publishable_ywmF35YANKsFEdZOs8wDdQ__jIezHTF';

const sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
const BUCKET="support-attachments";

const $=id=>document.getElementById(id);

const CATEGORY_LABELS={
  deposit:"Deposit",
  withdrawal:"Withdrawal",
  trading:"Trading Activity",
  account:"Account / Profile",
  security:"Security",
  technical:"Technical Issue",
  other:"Other"
};

let allRows=[];
const openIds=new Set();

function esc(v){
  return String(v==null?"":v)
    .replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
    .replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}

function showMsg(text,isError){
  const el=$("msg");
  el.textContent=text;
  el.style.display=text?"block":"none";
  el.style.borderColor=isError?"#71343c":"";
  el.style.color=isError?"#ff9c9c":"";
}

function fmt(d){
  const x=new Date(d);
  return Number.isNaN(x.getTime())?"":x.toLocaleString("en-GB",{
    day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"
  });
}

/* ---- 2. AUTH ---------------------------------------------- */

async function ensureAdmin(user){
  const {data,error}=await sb
    .from("profiles").select("role").eq("id",user.id).maybeSingle();
  return !error&&data&&data.role==="admin";
}

function showLogin(message){
  $("app").classList.add("hidden");
  $("loginView").classList.remove("hidden");
  const n=$("loginMsg");
  n.textContent=message||"";
  n.style.display=message?"block":"none";
}

async function showApp(user){
  $("loginView").classList.add("hidden");
  $("app").classList.remove("hidden");
  $("adminEmail").textContent=user.email||"";
  await loadRequests();
}

async function boot(){
  const {data}=await sb.auth.getSession();
  const user=data&&data.session?data.session.user:null;

  if(!user){ showLogin(""); return; }

  if(await ensureAdmin(user)){
    await showApp(user);
  }else{
    await sb.auth.signOut();
    showLogin("This account is not an admin.");
  }
}

async function login(){
  const email=$("email").value.trim();
  const password=$("password").value;

  if(!email||!password){ showLogin("Enter email and password."); return; }

  $("loginBtn").disabled=true;
  const {data,error}=await sb.auth.signInWithPassword({email,password});
  $("loginBtn").disabled=false;

  if(error||!data.user){ showLogin("Login failed. Check email and password."); return; }

  if(await ensureAdmin(data.user)){
    await showApp(data.user);
  }else{
    await sb.auth.signOut();
    showLogin("This account is not an admin.");
  }
}

/* ---- 3. DATA ---------------------------------------------- */

async function loadRequests(){
  const {data,error}=await sb
    .from("support_requests")
    .select("*")
    .order("created_at",{ascending:false})
    .limit(500);

  if(error){
    console.error(error);
    showMsg("Could not load support requests: "+error.message,true);
    return;
  }

  showMsg("");
  allRows=data||[];
  render();
}

function render(){
  const count=s=>allRows.filter(r=>r.status===s).length;
  $("cntPending").textContent=count("pending");
  $("cntResolved").textContent=count("resolved");
  $("cntClosed").textContent=count("closed");

  const q=$("srSearch").value.trim().toLowerCase();
  const f=$("srFilter").value;

  const rows=allRows.filter(r=>{
    if(f!=="all"&&r.status!==f) return false;
    if(!q) return true;
    return [r.ticket,r.email,r.subject].some(v=>String(v||"").toLowerCase().includes(q));
  });

  const box=$("srTable");

  if(!rows.length){
    box.innerHTML='<div class="empty">No support requests found.</div>';
    return;
  }

  box.innerHTML=
    "<table><thead><tr><th>Date</th><th>Ticket</th><th>Client</th><th>Category</th><th>Subject</th><th>Status</th></tr></thead><tbody>"+
    rows.map(r=>{
      const open=openIds.has(r.id);
      const status=["pending","resolved","closed"].includes(r.status)?r.status:"pending";

      let html=
        '<tr class="sr-row" data-id="'+esc(r.id)+'">'+
        "<td>"+esc(fmt(r.created_at))+"</td>"+
        '<td class="sr-ticket">'+esc(r.ticket)+"</td>"+
        "<td>"+esc(r.email||"-")+"</td>"+
        "<td>"+esc(CATEGORY_LABELS[r.category]||r.category)+"</td>"+
        "<td>"+esc(r.subject)+"</td>"+
        '<td><select class="sr-status-select" data-id="'+esc(r.id)+'">'+
          ["pending","resolved","closed"].map(s=>
            '<option value="'+s+'"'+(s===status?" selected":"")+">"+s.charAt(0).toUpperCase()+s.slice(1)+"</option>"
          ).join("")+
        "</select></td></tr>";

      if(open){
        html+=
          '<tr class="sr-detail"><td colspan="6">'+
          '<div class="sr-meta">From: '+esc(r.email||"-")+
            (r.email_sent_at?" • Email sent to team: "+esc(fmt(r.email_sent_at)):" • Email notification NOT sent")+
          "</div>"+
          '<div class="sr-msg">'+esc(r.message)+"</div>"+
          (r.attachment_path
            ? '<button class="btn sr-attach" type="button" data-path="'+esc(r.attachment_path)+'">📎 Open attachment'+
              (r.attachment_name?" ("+esc(r.attachment_name)+")":"")+"</button>"
            : '<span class="sr-meta">No attachment</span>')+
          "</td></tr>";
      }

      return html;
    }).join("")+
    "</tbody></table>";
}

async function setStatus(id,status){
  const {error}=await sb
    .from("support_requests")
    .update({status})
    .eq("id",id);

  if(error){
    console.error(error);
    showMsg("Could not update status: "+error.message,true);
    await loadRequests();
    return;
  }

  const row=allRows.find(r=>String(r.id)===String(id));
  if(row) row.status=status;

  showMsg("");
  render();
}

async function openAttachment(path){
  const {data,error}=await sb.storage.from(BUCKET).createSignedUrl(path,300);

  if(error||!data||!data.signedUrl){
    console.error(error);
    showMsg("Could not open attachment: "+(error?error.message:"unknown error"),true);
    return;
  }

  window.open(data.signedUrl,"_blank","noopener");
}

/* ---- 4. UI ------------------------------------------------ */

document.addEventListener("DOMContentLoaded",()=>{
  $("loginBtn").addEventListener("click",login);
  $("password").addEventListener("keydown",e=>{ if(e.key==="Enter") login(); });
  $("pwToggle").addEventListener("click",()=>{
    const p=$("password");
    p.type=p.type==="password"?"text":"password";
  });

  $("logoutBtn").addEventListener("click",async()=>{
    await sb.auth.signOut();
    showLogin("");
  });

  $("refreshBtn").addEventListener("click",loadRequests);
  $("srSearch").addEventListener("input",render);
  $("srFilter").addEventListener("change",render);

  $("srTable").addEventListener("change",e=>{
    const sel=e.target.closest(".sr-status-select");
    if(sel) setStatus(sel.dataset.id,sel.value);
  });

  $("srTable").addEventListener("click",e=>{
    const attach=e.target.closest(".sr-attach");
    if(attach){ openAttachment(attach.dataset.path); return; }

    if(e.target.closest(".sr-status-select")) return;

    const row=e.target.closest(".sr-row");
    if(!row) return;

    const id=row.dataset.id;
    const numeric=allRows.find(r=>String(r.id)===id);
    const key=numeric?numeric.id:id;

    if(openIds.has(key)) openIds.delete(key); else openIds.add(key);
    render();
  });

  boot();
});
