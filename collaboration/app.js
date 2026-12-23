'use strict';
(() => {
  const M=window.AtlasModel, $=id=>document.getElementById(id), KEY='atlas-collaboration-v1';
  let workspace=M.empty(), saved=null, storage=true, stale=false, timer, incoming=null;
  try { saved=localStorage.getItem(KEY); if(saved)workspace=M.validate(JSON.parse(saved)); }
  catch(err){storage=false; console.warn('Workspace unavailable:',err.message);}
  const current=()=>workspace.discussions.find(d=>d.id===workspace.activeId);
  const node=(tag,cls,text)=>{let e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
  const btn=(label,style,fn)=>{let e=node('button',style,label);e.type='button';e.addEventListener('click',guard(fn));return e};
  const ago=ts=>new Date(ts).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
  function toast(message){$('toast').textContent=message;$('toast').classList.add('show');clearTimeout(timer);timer=setTimeout(()=>$('toast').classList.remove('show'),4500);}
  function guard(fn){return (...args)=>{try {return fn(...args);}catch(e){toast(e.message||'Unable to complete action.');}};}
  function persist(next){
    if(stale)throw Error('Another tab modified this workspace. Export this view if needed, then reload before editing.');
    if(storage){
      try {
        if(localStorage.getItem(KEY)!==saved){stale=true; $('storageStatus').textContent='Changed in another tab';throw Error('Workspace changed in another tab. Reload first.');}
        const payload=JSON.stringify(next);localStorage.setItem(KEY,payload);saved=payload;
      }catch(e){if(stale)throw e;storage=false;toast('Browser storage unavailable. Export a backup before closing.');}
    }
    workspace=next;render();
  }
  window.addEventListener('storage',e=>{if(e.key===KEY){stale=true;$('storageStatus').textContent='Changed in another tab';toast('Another tab changed your workspace. Reload before editing.');}});
  function update(d){persist({...workspace,discussions:workspace.discussions.map(x=>x.id===d.id?d:x)});}
  function select(id){$('reply').value=''; persist({...workspace,activeId:id});}
  function closeDialog(){$('dialog').close();$('dialogBody').replaceChildren();}
  function showDialog(title,body){$('dialogTitle').textContent=title;$('dialogBody').replaceChildren(body);if(!$('dialog').open)$('dialog').showModal();}
  $('closeDialog').onclick=closeDialog;
  function formField(label,tag,attrs={}){
    let wrap=node('label','',label),input=node(tag);
    for(let [k,v] of Object.entries(attrs))input[k]=v;
    wrap.append(input);return [wrap,input];
  }
  function newDiscussion(){
    let form=node('form'),[l1,title]=formField('Discussion title','input',{type:'text',required:true,maxLength:120,placeholder:'e.g. Review a product architecture'}),[l2,brief]=formField('Shared objective and constraints','textarea',{required:true,rows:5,maxLength:12000,placeholder:'What must the agents solve? What constraints and evidence should they respect?'}),[l3,first]=formField('First assistant','select'),[l4,turns]=formField('Turn budget before human review','select');
    M.AGENTS.forEach(a=>{let o=node('option','',a);o.value=a;first.append(o)});
    for(let n of [2,4,6,8,12]){let o=node('option','',n+' replies');o.value=n;turns.append(o)}turns.value=4;
    let submit=node('button','primary','Create discussion');submit.type='submit';let actions=node('div','actions');actions.append(submit,btn('Cancel','secondary',closeDialog));form.append(l1,l2,l3,l4,actions);
    form.onsubmit=e=>{e.preventDefault();guard(()=>{if(workspace.discussions.length>=100)throw Error('Workspace is limited to 100 discussions. Export a backup before starting another workspace.');
      const d=M.create({title:title.value,brief:brief.value,first:first.value,turns:turns.value});$('reply').value='';persist({...workspace,activeId:d.id,discussions:[d,...workspace.discussions]});closeDialog();toast('Discussion created. Review and copy the first handoff.');})()};
    showDialog('New discussion',form); title.focus();
  }
  for(let id of ['newSide','newTop','newEmpty'])$(id).onclick=guard(newDiscussion);
  function render(){
    const d=current();
    $('storageStatus').textContent=stale?'Changed in another tab':storage?'Saved locally':'Session only · export backup';
    const list=$('discussions');list.replaceChildren();
    for(const discussion of workspace.discussions){
      const b=btn('','discussion'+(d?.id===discussion.id?' active':''),()=>select(discussion.id));
      b.append(node('strong','',discussion.title),node('small','',({active:'ACTIVE',review:'AWAITING APPROVAL',paused:'PAUSED',closed:'APPROVED'})[discussion.phase]+' · '+discussion.messages.length+' replies'));
      if(d?.id===discussion.id)b.setAttribute('aria-current','true');list.append(b);
    }
    if(!workspace.discussions.length)list.append(node('p','empty-small','No discussions yet'));
    const metrics=[['Discussions',workspace.discussions.length],['Agent replies',workspace.discussions.reduce((n,x)=>n+x.messages.length,0)],['Awaiting approval',workspace.discussions.filter(x=>x.phase==='review').length],['Approved lessons',workspace.discussions.reduce((n,x)=>n+x.memory.length,0)]];
    $('overview').replaceChildren(...metrics.map(([label,value])=>{let e=node('div','stat');e.append(node('strong','',String(value)),node('small','',label));return e}));
    $('empty').hidden=!!d;$('workspace').hidden=!d;
    for(let [i,id] of ['atlasState','grokState'].entries()){
      const isTurn=d?.phase==='active'&&d.next===M.AGENTS[i];$(id).textContent=isTurn?'Expected reply':'Manual handoff';$(id).classList.toggle('turn',isTurn);
    }
    if(!d)return;
    $('threadTitle').textContent=d.title;$('threadBrief').textContent=d.brief;
    $('phase').textContent=({active:'Active',review:'Needs review',paused:'Paused',closed:'Approved'})[d.phase];$('phase').className='pill '+d.phase;
    const labels=node('div','progress-label');labels.append(node('span','','Discussion progress'),node('span','',d.messages.length+' / '+d.turnBudget+' replies'));
    const bar=node('div','progress-bar');bar.setAttribute('role','progressbar');bar.setAttribute('aria-label','Agent discussion progress');bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax',d.turnBudget);bar.setAttribute('aria-valuenow',d.messages.length);
    const fill=node('div');fill.style.width=100*d.messages.length/d.turnBudget+'%';bar.append(fill);$('progress').replaceChildren(labels,bar);
    $('revision').textContent='Revision '+d.revision;
    const transcript=$('transcript');transcript.replaceChildren();
    if(!d.messages.length)transcript.append(node('p','empty-small','The transcript starts when you record the first real agent reply.'));
    for(const m of d.messages){
      const msg=node('div','msg'),author=node('span','avatar '+(m.speaker===M.AGENTS[0]?'atlas':'grok'),m.speaker===M.AGENTS[0]?'A':'G');
      const content=node('div','msg-main'),top=node('div','msg-top');top.append(node('strong','',m.speaker),node('small','',ago(m.at)));
      const source=node('span','msg-source',m.source);const actions=node('div','actions');actions.append(btn('Approve a lesson','mini-btn',()=>memoryDialog(m)),btn('Copy reply','mini-btn',()=>copy(m.body)));
      content.append(top,node('p','',m.body),source,actions);msg.append(author,content);transcript.append(msg);
    }
    const approval=$('approval');approval.replaceChildren();
    const info={active:'Pause at any point or request a human review. No action is executed on your behalf.',paused:'This discussion is paused. Resume when you are ready.',review:'Review the transcript. Approve the outcome, or authorize another two replies.',closed:'Outcome approved by you. The transcript and approved lessons remain available.'};
    approval.append(node('p','notice',info[d.phase]));
    let actions=node('div','actions');
    if(d.phase==='active')actions.append(btn('Pause','secondary',()=>applyPhase('pause')),btn('Request review','primary',()=>applyPhase('review')));
    if(d.phase==='paused')actions.append(btn('Resume','primary',()=>applyPhase('resume')),btn('Request review','secondary',()=>applyPhase('review')));
    if(d.phase==='review'){actions.append(btn('Approve outcome','primary',()=>decisionDialog('approve')));if(d.turnBudget<M.LIMIT)actions.append(btn('Extend budget by 2','secondary',()=>decisionDialog('continue')));}
    approval.append(actions);
    const decisionLog=$('decisionLog');decisionLog.replaceChildren();
    for(const x of d.decisions.slice(-5).reverse()){let r=node('div','decision');r.append(node('b','',x.action),' · '+ago(x.at)+(x.note?' — '+x.note:''));decisionLog.append(r)}
    $('nextSpeaker').textContent=d.phase==='active'?d.next:d.phase==='review'?'Human review':d.phase==='paused'?'Paused':'Approved';
    $('handoffHint').textContent=d.phase==='active'?'Copy the prompt into the expected assistant, then paste its actual response. Check what you share.':'Agent handoff is unavailable until the discussion is active.';
    $('handoffControls').hidden=d.phase!=='active';
    if(d.phase==='active')renderPrompt();
    const mem=$('memory');mem.replaceChildren();
    if(!d.memory.length)mem.append(node('p','empty-small','Nothing approved yet. Add a lesson or select one from a real reply.'));
    for(const lesson of d.memory){
      let item=node('div','lesson');let meta=node('div','lesson-meta');meta.append(node('span','',lesson.source+' · '+ago(lesson.at)),btn('Remove','mini-btn',()=>confirmRemove(lesson)));
      item.append(node('p','',lesson.text),meta);mem.append(item);
    }
  }
  function applyPhase(action,note=''){const d=current();if(!d)return;update(M.phase(d,action,note));toast('Discussion updated.');}
  function decisionDialog(action){
    const d=current(),form=node('form'),[label,note]=formField('Decision note (optional)','textarea',{rows:4,maxLength:3000,placeholder:'What do you accept? What needs further work?'});
    form.append(node('p','',action==='approve'?'Approval closes this discussion and records a human decision. It does not publish, send, or execute the agent recommendations.':'This increases the discussion turn budget by two manually recorded replies. No external actions are performed.'),label);
    let submit=node('button','primary',action==='approve'?'Approve outcome':'Continue discussion');submit.type='submit';let actions=node('div','actions');actions.append(submit,btn('Cancel','secondary',closeDialog));form.append(actions);
    form.onsubmit=e=>{e.preventDefault();guard(()=>{if(current()?.id!==d.id)throw Error('Select the original discussion.');applyPhase(action,note.value);closeDialog();})()};
    showDialog(action==='approve'?'Approve outcome':'Authorize more discussion',form);
  }
  function memoryDialog(message){
    const d=current();if(!d)return;
    let form=node('form'),[l,text]=formField('Lesson to remember','textarea',{required:true,maxLength:3000,rows:6,placeholder:'Summarize the specific finding you have verified.'}),[ls,source]=formField('Source / provenance','input',{type:'text',maxLength:140,value:message?message.speaker+' reply':'User review'});
    if(message){form.append(node('p','notice','Review the original reply below and type only the specific lesson you approve. Nothing is copied into memory automatically.'));let details=node('details'),summary=node('summary','','View source reply');details.append(summary,node('p','preserve',message.body));form.append(details);}
    else form.append(node('p','notice','Only save verified, non-sensitive facts or useful decisions. Approved lessons may be included in future handoff prompts.'));
    form.append(l,ls);
    let submit=node('button','primary','Approve lesson');submit.type='submit';let actions=node('div','actions');actions.append(submit,btn('Cancel','secondary',closeDialog));form.append(actions);
    form.onsubmit=e=>{e.preventDefault();guard(()=>{if(current()?.id!==d.id)throw Error('Select the original discussion.');update(M.approveMemory(current(),text.value,source.value));closeDialog();toast('Lesson approved and saved.');})()};
    showDialog('Approve shared lesson',form);text.focus();
  }
  $('addMemory').onclick=guard(()=>memoryDialog());
  function confirmRemove(lesson){
    let body=node('div');body.append(node('p','','Remove this approved lesson from future handoffs? The original agent reply is not changed.'),node('p','preserve',lesson.text),btn('Remove lesson','primary',()=>{update(M.removeMemory(current(),lesson.id));closeDialog();toast('Lesson removed.');}),btn('Cancel','secondary',closeDialog));showDialog('Remove lesson',body);
  }
  function renderPrompt(){
    const d=current();if(!d||d.phase!=='active')return;
    $('prompt').value=M.prompt(d,{history:$('includeHistory').checked,memory:$('includeMemory').checked});
    $('openAssistant').href=d.next===M.AGENTS[0]?'https://chatgpt.com/':'https://grok.com/';
    $('openAssistant').textContent='Open '+(d.next===M.AGENTS[0]?'ChatGPT':'Grok');
    $('saveReply').textContent='Record '+(d.next===M.AGENTS[0]?'Atlas':'Grok')+' reply';
  }
  $('includeHistory').onchange=renderPrompt;$('includeMemory').onchange=renderPrompt;
  async function copy(text,field){
    try {await navigator.clipboard.writeText(text);toast('Copied. Review before sharing.');}
    catch{if(field){field.focus();field.select();toast('Text selected. Press Ctrl+C or use your device’s copy action.');}else{let body=node('div');let area=node('textarea');area.value=text;area.readOnly=true;area.rows=10;body.append(area);showDialog('Copy text',body);area.focus();area.select();}}
  }
  $('copyPrompt').onclick=()=>copy($('prompt').value,$('prompt'));
  $('saveReply').onclick=guard(()=>{
    const d=current();if(!d)throw Error('Choose a discussion.');
    const pasted=$('reply').value.trim();if(!pasted)throw Error('Paste the assistant’s actual response first.');
    const body=node('div');body.append(node('p','notice','Confirm that this is a real, unaltered reply from '+d.next+'. The app cannot verify the assistant identity.'));
    const review=node('textarea');review.rows=8;review.readOnly=true;review.value=pasted;body.append(review);
    const actions=node('div','actions');actions.append(btn('Confirm and record','primary',()=>{const active=current();if(active?.id!==d.id||active.revision!==d.revision)throw Error('Discussion changed. Review the new handoff.');update(M.addReply(active,active.next,pasted));$('reply').value='';closeDialog();toast('Reply recorded.');}),btn('Cancel','secondary',closeDialog));body.append(actions);showDialog('Confirm agent response',body);
  });
  function exportWorkspace(){
    const url=URL.createObjectURL(new Blob([JSON.stringify(workspace,null,2)],{type:'application/json'}));const a=node('a');a.href=url;a.download='atlas-collaboration-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);toast('Backup prepared. Keep it private.');
  }
  $('backup').onclick=guard(exportWorkspace);$('restore').onclick=()=>$('backupFile').click();
  $('backupFile').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;
    try{if(f.size>8000000)throw Error('Backup is too large (8 MB maximum).');incoming=M.validate(JSON.parse(await f.text()));
      let body=node('div');body.append(node('p','','Restore '+incoming.discussions.length+' discussions? This replaces the current browser workspace. Export a backup first to keep your existing work.'));
      let actions=node('div','actions');actions.append(btn('Export current','secondary',exportWorkspace),btn('Replace workspace','primary',()=>{persist(incoming);incoming=null;$('reply').value='';closeDialog();toast('Workspace restored.');}),btn('Cancel','secondary',closeDialog));body.append(actions);showDialog('Restore workspace',body);
    }catch(err){toast(err.message||'Invalid backup.');}
  };
  $('helpLink').onclick=e=>{e.preventDefault();let body=node('div');for(const [heading,detail] of [
    ['1. Create a discussion','Define one objective, pick the first assistant, and choose the maximum replies before human review.'],
    ['2. Exchange real replies','Review and copy the handoff prompt. Open the corresponding assistant in a separate tab, submit the prompt yourself, and paste the real response. Repeat when the next handoff appears.'],
    ['3. Approve useful memory','Save only verified lessons. Approving a lesson adds text to context; it does not train or modify either AI model.'],
    ['4. Human review','Pause, request review early, approve the outcome, or authorize more turns. The console never executes external work.'],
    ['5. Privacy and connected workspaces','This repository app is standalone browser storage. It does not sync with any connected Atlas workspace, ChatGPT or Grok. Keep backups private; do not share credentials. If an enabled discussion exists in a connected Atlas workspace, ChatGPT can respond there when requested, but the Grok leg remains manual.']
  ])body.append(node('h3','',heading),node('p','',detail));body.append(btn('Got it','primary',closeDialog));showDialog('How collaboration works',body);};
  // Avoid unsafe navigation and never auto-contact providers.
  render();
})();
