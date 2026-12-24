"use strict";
const $ = id => document.getElementById(id);
let state, discussion, busy = false, selected = null;
const el=(tag, text, cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const statusText=s=>({ready:"Ready",running:"Running",review:"Review required",approved:"Approved"})[s]||s;
const money=n=>"$"+Number(n).toFixed(3);
function notice(text="",error=false){$("notice").textContent=text;$("notice").className=text?"notice"+(error?" error":""):""}
async function request(path,method="GET",body){
  const options={method,cache:"no-store",headers:{}};
  if(method!=="GET"){options.headers["X-Atlas-CSRF"]=state.csrf;if(body!==undefined){options.headers["Content-Type"]="application/json";options.body=JSON.stringify(body)}}
  const result=await fetch(path,options);const data=await result.json();
  if(!result.ok)throw new Error(typeof data.detail==="string"?data.detail:"The request was invalid. Refresh and try again.");
  return data;
}
function showNew(){if(busy)return;$("create-panel").hidden=false;$("empty").hidden=true;$("title").focus()}
function renderState(){
  $("connection").textContent=(state.transport==="https"?"Local HTTPS · ":"Local HTTP · ")+(state.live_ready?"Live available · confirmation required":"Simulation only");
  const c=$("metrics");c.replaceChildren();
  for(const [v,l] of [[state.discussion_count,"Discussions"],[state.turn_count,"Replies"],[state.memory_count,"Approved lessons"],[money(state.usage.estimated_reserved_usd_today),"Reserved estimate today (UTC)"]]){
    const item=el("div",undefined,"metric");item.append(el("strong",String(v)),el("small",l));c.append(item);
  }
  const p=$("providers");p.replaceChildren();
  for(const [name,provider] of Object.entries(state.providers)){
    const item=el("div",undefined,"provider"),txt=el("div");txt.append(el("strong",name==="Atlas"?"Atlas · OpenAI API":"Grok · xAI API"),el("small",provider.model||"No model configured"));
    item.append(el("div",name==="Atlas"?"A":"G","agent-icon"),txt,el("span",provider.configured?"Configured":"Not configured","pill"));p.append(item);
  }
  const list=$("discussions");list.replaceChildren();
  for(const d of state.discussions){const b=el("button",undefined,"discussion-button");b.append(el("strong",d.title),el("small",statusText(d.status)+" · "+d.turn_count+" replies"));b.setAttribute("aria-current",String(d.id===selected));b.disabled=busy;b.onclick=()=>load(d.id);list.append(b)}
  $("new").disabled=busy;
}
function renderMemories(){
  const c=$("memories");c.replaceChildren();if(!discussion)return;
  const query=$("memory-search").value.toLowerCase();
  for(const m of discussion.memories.filter(m=>m.body.toLowerCase().includes(query))){
    const item=el("div",undefined,"row-item");item.append(el("small",m.shared?"Across discussions":"This discussion only","muted"),el("p",m.body));
    const del=el("button","Remove lesson","secondary");del.disabled=busy||discussion.status==="running";del.onclick=()=>{if(confirm("Remove this lesson from future retrieval?"))action(()=>request("/api/discussions/"+selected+"/memory/"+m.id,"DELETE"))};item.append(del);c.append(item);
  }
  if(!c.childNodes.length)c.append(el("p","No matching approved lessons.","muted"));
}
function renderDiscussion(){
  $("workspace").hidden=!discussion;$("empty").hidden=!!discussion||!$("create-panel").hidden;if(!discussion)return;
  const d=discussion, running=busy||d.status==="running", existing=d.runs[0]?.mode;
  $("discussion-title").textContent=d.title;$("discussion-brief").textContent=d.brief;$("status").textContent=statusText(d.status);
  $("rubric").textContent=d.evaluation.reply_count?d.evaluation.complete_format_count+"/"+d.evaluation.reply_count+" complete formats · not a fact check":"";
  const transcript=$("transcript");transcript.replaceChildren();
  if(!d.turns.length)transcript.append(el("p","No replies yet. Start a simulation or configure live APIs."));
  for(const t of d.turns){
    const card=el("article",undefined,"reply "+(t.provider==="Grok"?"grok":"atlas"));
    const top=el("div",undefined,"split");
    top.append(el("h3",t.provider+" · Reply "+t.seq),el("span",t.mode==="mock"?"SIMULATION":t.model,"pill"));
    card.append(top,el("div",t.body,"body"));
    if(t.mode==="live")card.append(el("p","Reported tokens: "+(t.input_tokens??"unknown")+" input / "+(t.output_tokens??"unknown")+" output","muted"));
    transcript.append(card);
  }
  if(d.status==="running")transcript.append(el("p","Waiting for provider replies. No need to refresh the page.","muted"));
  const history=$("runs");history.replaceChildren();
  if(!d.runs.length)history.append(el("p","No runs yet."));
  for(const r of d.runs){const row=el("div",undefined,"row-item");row.append(el("strong",(r.mode==="live"?"Live":"Simulation")+" · "+r.status),el("p",r.requested+" requested replies · "+r.created));if(r.error)row.append(el("p",r.error,"error"));history.append(row)}
  const mode=$("mode");mode.options[1].disabled=!state.live_ready && existing!=="live";
  if(existing)mode.value=existing;else if(mode.value==="live"&&!state.live_ready)mode.value="mock";
  mode.disabled=running||!!existing||d.status!=="ready";$("turns").disabled=running||d.status!=="ready";$("use-memory").disabled=running||d.status!=="ready";
  updateMode();
  const reviewable=!running&&d.status==="review";
  $("review-note").disabled=!reviewable;$("approve").disabled=!reviewable;$("continue").disabled=!reviewable;
  const decisions=$("decisions");decisions.replaceChildren();
  for(const r of d.decisions){const row=el("div",undefined,"row-item");row.append(el("strong",r.action==="approve"?"Outcome approved":"Continuation authorized"),el("small"," · "+r.created,"muted"));if(r.note)row.append(el("p",r.note));decisions.append(row)}
  const source=$("source"),prev=source.value;source.replaceChildren();source.append(new Option("Choose a live reply…",""));
  for(const t of d.turns.filter(t=>t.mode==="live"))source.append(new Option(t.provider+" · Reply "+t.seq,t.id));
  if([...source.options].some(o=>o.value===prev))source.value=prev;
  for(const id of ["source","lesson","shared","save-lesson"])$(id).disabled=running||source.options.length===1;
  renderMemories();
}
function updateMode(){
  const live=$("mode").value==="live",ready=discussion?.status==="ready"&&!busy;
  $("live-warning").hidden=!live;$("confirmed").disabled=!live||!ready;
  $("run").disabled=!ready||(live&&(!state.live_ready||!$("confirmed").checked));
  $("run").textContent=busy?"Working…":live?"Start live run":"Start simulation";
  $("run-note").textContent=discussion?.status!=="ready"?"Review the current result before continuing.":live?
    "Up to "+state.limits.daily_requests+" daily requests · "+money(state.limits.per_run_estimate_usd)+" estimated/run · "+money(state.limits.daily_estimate_usd)+" estimated/day.": "Synthetic replies only. No model is contacted.";
}
async function refresh(){state=await request("/api/state");renderState()}
async function load(id){if(busy)return;try{selected=id;discussion=await request("/api/discussions/"+id);$("create-panel").hidden=true;renderState();renderDiscussion();notice()}catch(e){notice(e.message,true)}}
async function action(fn,message=""){
  if(busy)return false;busy=true;renderState();renderDiscussion();notice("Working…");
  let ok=false;
  try{discussion=await fn();selected=discussion.id;await refresh();notice(message||"Saved locally.");ok=true}
  catch(e){notice(e.message,true);try{await refresh();if(selected)discussion=await request("/api/discussions/"+selected)}catch{}}
  finally{busy=false;$("confirmed").checked=false;renderState();renderDiscussion()}
  return ok;
}
$("new").onclick=showNew;$("empty-new").onclick=showNew;
$("create-form").onsubmit=async e=>{e.preventDefault();const ok=await action(()=>request("/api/discussions","POST",{title:$("title").value,brief:$("brief").value}));if(ok){$("create-form").reset();$("create-panel").hidden=true;renderDiscussion()}};
$("mode").onchange=()=>{$("confirmed").checked=false;updateMode()};$("confirmed").onchange=updateMode;
$("run-form").onsubmit=async e=>{e.preventDefault();if($("run").disabled)return;
  const payload={mode:$("mode").value,turns:Number($("turns").value),confirmed:$("confirmed").checked,use_memory:$("use-memory").checked,expected_revision:discussion.revision};
  await action(()=>request("/api/discussions/"+selected+"/run","POST",payload),"Run stopped at the review gate. Check run history for any errors.");
};
for(const id of ["approve","continue"])$(id).onclick=async()=>{if(await action(()=>request("/api/discussions/"+selected+"/review","POST",{action:id,note:$("review-note").value})))$("review-note").value=""};
$("memory-form").onsubmit=async e=>{e.preventDefault();if(!$("source").value||!$("lesson").value.trim()){notice("Choose a live reply and enter a verified lesson.",true);return}if(await action(()=>request("/api/discussions/"+selected+"/memory","POST",{turn_id:$("source").value,body:$("lesson").value,shared:$("shared").checked}))){$("lesson").value="";$("shared").checked=false}};
$("memory-search").oninput=renderMemories;
$("export").onclick=()=>{location.assign("/api/export")};
(async()=>{try{await refresh();if(state.discussions.length)await load(state.discussions[0].id)}catch(e){notice("Could not connect to local server: "+e.message,true)}})();
