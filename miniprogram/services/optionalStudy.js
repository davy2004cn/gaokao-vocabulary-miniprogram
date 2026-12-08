const S=require('./store'),Cat=require('../core/catalog'),{epoch}=require('../core/reduceEvent');
function allowance(db,date,settings){
 const x=db.extraStudy?.[date]||{},contacts=Number(x.contacts||0),newWords=Number(x.newWords||0),baseline=Number(x.baseline||0);
 if(![contacts,newWords,baseline].every(Number.isInteger)||contacts<0||contacts>10000||newWords<0||newWords>2000||newWords>contacts||baseline<0||baseline>10000)throw Error('加学设置不正确，请重新读取档案');
 const seconds=Number(x.seconds||0);if(!Number.isFinite(seconds)||seconds<0||seconds>10800)throw Error('加学时间不正确');return {contacts,newWords,baseline,seconds};
}
function checkLatest(db){const latest=S.load(db.profile.id);if(!latest||latest.updatedAt!==db.updatedAt||JSON.stringify(latest.practiceSessions||[])!==JSON.stringify(db.practiceSessions||[]))throw Error('记录已更新，请重新进入后继续');}
function grant(db,date){
 checkLatest(db);const L=require('./learning');if(!db.assessment)throw Error('先完成起点定位，再安排加学');const q=L.queue(db,date);if(q.blocked)throw Error(q.blocked);if(q.tasks.length)throw Error('先完成当前这份安排，再选择多学一点');
 const completed=db.events.filter(e=>e.date===date&&e.optionalExtra&&['answer','introduced','semester_contact'].includes(e.kind));
 const copy=S.clone(db),baseline=db.events.filter(e=>e.date===date&&e.source==='baseline_review').length;
 copy.extraStudy=copy.extraStudy||{};
 copy.extraStudy[date]={seconds:120,contacts:completed.length+3,newWords:completed.filter(e=>e.kind==='introduced').length+1,baseline};
 S.save(copy);Object.assign(db,copy);return copy.extraStudy[date];
}
function startPractice(db,date){
 checkLatest(db);const old=(db.practiceSessions||[]).find(s=>s.date===date&&!s.completed);if(old)return old;
 const view=Cat.view(db);
 const ids=[...new Set(view.events.filter(e=>e.date===date&&['answer','introduced'].includes(e.kind)&&!view.states[e.entry_id]?.paperPending).map(e=>e.entry_id))];
 if(!ids.length)throw Error('今天还没有可以再练的词');

 const copy=S.clone(db),session={id:S.id(),date,ids,answers:[],completed:false};copy.practiceSessions=copy.practiceSessions||[];copy.practiceSessions.push(session);S.save(copy);Object.assign(db,copy);return session;
}
function practiceQueue(db,date){const session=(db.practiceSessions||[]).find(s=>s.date===date&&!s.completed);if(!session)return {session:(db.practiceSessions||[]).filter(s=>s.date===date).slice(-1)[0]||null,tasks:[]};const done=new Set(session.answers.map(a=>a.entry_id)),index=new Map(Cat.words.map(w=>[w.id,w]));const cost=require('../core/dynamicPlan').costs(Cat.events(db.events)).seconds;return {session,practiceSeconds:cost.practice,tasks:session.ids.filter(id=>!done.has(id)&&index.has(id)).map(id=>({w:index.get(id),kind:'practice',new:false,practiceId:session.id,reason:'自愿再练：不增加间隔成功次数，不刷长期掌握'}))};}
function recordPractice(db,task,confidence,choice,date){
 checkLatest(db);if(!['sure','guess','unknown'].includes(confidence))throw Error('请选择确定、猜的或不认识');const q=practiceQueue(db,date);if(q.session?.id!==task.practiceId||!q.tasks.some(t=>t.w.id===task.w.id))throw Error('这张练习卡已完成，请重新读取');
 const copy=S.clone(db),session=copy.practiceSessions.find(s=>s.id===task.practiceId),correct=confidence!=='unknown'&&choice===task.w.id,success=correct&&confidence==='sure';
 const answer={budgetSeconds:q.practiceSeconds,...(Number.isFinite(task.activeSeconds)?{activeSeconds:Math.max(0,Math.min(300,task.activeSeconds)),timingVersion:require('../core/dynamicPlan').version}:{}),entry_id:task.w.id,date,correct,confidence,choice_id:confidence==='unknown'?null:choice};session.answers.push(answer);session.completed=session.answers.length===session.ids.length;
 const previous=Cat.states(copy.states,copy.events)[task.w.id]||{};copy.states[task.w.id]={...previous,lastExposureAt:date,...(success?{}:{status:'learning',phase:'fragile',targetSuccesses:Math.min(6,Math.max(4,previous.targetSuccesses||4)+1),delayed30:false,lastObjective:false,lastResult:confidence==='guess'?'guess':'unknown',due:Math.min(previous.due??Infinity,epoch(date)+1)})};
 S.save(copy);Object.assign(db,copy);return answer;
}
function validateImport(raw,ids){
 const validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
 if(raw.extraStudy!==undefined){
  if(!raw.extraStudy||typeof raw.extraStudy!=='object'||Array.isArray(raw.extraStudy))throw Error('加学记录格式不正确');
  for(const [date,x]of Object.entries(raw.extraStudy)){if(!validDate(date)||!x||(x.seconds!==undefined&&(!Number.isFinite(x.seconds)||x.seconds<0||x.seconds>10800))||![x.contacts,x.newWords,x.baseline].every(Number.isInteger)||x.contacts<0||x.contacts>10000||x.newWords<0||x.newWords>2000||x.newWords>x.contacts||x.baseline<0||x.baseline>10000)throw Error('加学记录格式不正确');}
 }
 if(raw.practiceSessions!==undefined){
  if(!Array.isArray(raw.practiceSessions))throw Error('再练记录格式不正确');const seen=new Set();
  for(const s of raw.practiceSessions){if(!s||typeof s.id!=='string'||seen.has(s.id)||!validDate(s.date)||!Array.isArray(s.ids)||!Array.isArray(s.answers)||new Set(s.ids).size!==s.ids.length||s.ids.some(id=>!ids.has(id))||new Set(s.answers.map(a=>a?.entry_id)).size!==s.answers.length||s.answers.some(a=>!a||!s.ids.includes(a.entry_id)||!['sure','guess','unknown'].includes(a.confidence)||typeof a.correct!=='boolean'||a.date!==s.date))throw Error('再练记录格式不正确');seen.add(s.id);}
 }
}
module.exports={allowance,grant,startPractice,practiceQueue,recordPractice,validateImport};
