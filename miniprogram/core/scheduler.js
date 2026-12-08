const {epoch,iso,recallRate}=require('./reduceEvent');
const startFit=require('./startFit');
const unitCache=new WeakMap();function unit(w){if(!w||typeof w!=='object')return undefined;if(unitCache.has(w))return unitCache.get(w);const key=w.word&&w.meaning?String(w.word).toLowerCase()+'|'+w.meaning+'|'+w.pos:w.id;unitCache.set(w,key);return key;}

function policy(events,date,newLimit,states={},cap=10){const t=epoch(date),answers=events.filter(e=>e.kind==='answer'&&e.correct!==undefined&&!e.assisted&&e.question_type!=='context').slice(-30),rate=recallRate(events,date);
let limit=rate===null?newLimit:rate<.8?Math.min(newLimit,Math.max(1,Math.floor(newLimit/2))):newLimit;
const dates=[...new Set(events.filter(e=>['answer','introduced'].includes(e.kind)).map(e=>e.date))].sort(),before=dates.filter(d=>d<date);let recovery=false;
for(let i=Math.max(0,dates.length-5);i<dates.length;i++){const d=dates[i],prior=dates[i-1];if(prior&&epoch(d)-epoch(prior)>=7&&dates.slice(i).filter(x=>x<=date).length<3)recovery=true;}
if(before.length&&t-epoch(before[before.length-1])>=7)recovery=true;if(recovery)limit=Math.min(limit,1);
const recentBase=answers.filter(e=>e.source==='baseline_review'),baseRate=recentBase.length>=10?recentBase.filter(e=>e.correct&&e.confidence==='sure').length/recentBase.length:null;
const backlog=Object.values(states).filter(s=>s.due!=null&&s.due<=t||s.paperPending).length;
return {newLimit:limit,rate,recovery,baseQuota:baseRate!==null&&baseRate>=.9?1:2,initialBase:backlog===0&&!events.some(e=>(e.kind==='answer'&&['baseline_initial','baseline_review'].includes(e.source))||(e.kind==='paper_planned'&&e.baselineInitial)),backlog,cap};}
function baselineBands(events,count,initial=false){if(initial)return Array(count).fill('near');const pattern=['near','near','near','near','near','near','near','next','next','far'],done=events.filter(e=>e.kind==='answer'&&e.source==='baseline_review').length;return Array.from({length:count},(_,i)=>pattern[(done+i)%pattern.length]);}
function chooseBaseline(candidates,level,bands){const remaining=[...candidates],picked=[];for(const band of bands){let index=remaining.findIndex(w=>band==='near'?w.level===level-1:band==='next'?w.level===level-2:band==='far'?w.level<=level-3:false);if(index<0)index=0;if(index>=0&&remaining[index])picked.push(...remaining.splice(index,1));}return picked;}
function selectDaily(words,states,events,date,cap,newLimit,level=1,returning=false,options={}){const t=epoch(date),today=events.filter(e=>e.date===date&&['answer','introduced'].includes(e.kind)),used=new Set(today.map(e=>e.entry_id));let left=Math.max(0,cap-today.length);if(!left)return [];
const byId=new Map(words.map(w=>[w.id,w])),usedUnits=new Set(today.map(e=>unit(byId.get(e.entry_id))).filter(Boolean));const eligible=words.filter(w=>!used.has(w.id)&&!usedUnits.has(unit(w))),pending=eligible.filter(w=>states[w.id]?.paperPending&&(!states[w.id].paperEnd||epoch(states[w.id].paperEnd)<t));const isFar=w=>w&&w.level<=level-3;
const lowPriority=w=>isFar(w)&&(states[w.id]?.baselineFamiliar||states[w.id]?.status==='stable')&&!states[w.id]?.easyForget;
let farUsed=today.some(e=>isFar(byId.get(e.entry_id))&&(String(e.source||'').startsWith('baseline_')||e.correct&&e.confidence==='sure'));
let tasks=[],taskUnits=new Set(),time=options.time,seconds=time?Math.max(0,time.budgetSeconds-require('./dynamicPlan').spent(events,date,time.costs)):Infinity,reserve=time?Math.min(seconds*.45,(options.policy?.newLimit||0)*time.costs.new):0,protect=false;function add(w,kind,reason){const low=isFar(w)&&(kind==='baseline'||kind==='review'&&lowPriority(w));if(low&&farUsed)return;const cost=time?time.costs[kind==='new'?'new':kind==='baseline'?'baseline':kind==='return'?'return':kind==='context'?'context':'review']:0;if(left&&seconds-cost>=(protect?reserve:0)&&!taskUnits.has(unit(w))){if(low)farUsed=true;taskUnits.add(unit(w));tasks.push({w,kind,reason,new:kind==='new',baseline:kind==='baseline',budgetSeconds:cost});left--;seconds-=cost;}}
pending.forEach(w=>{add(w,'return','纸面学习后逐词验收，不补录每日勾选');const task=tasks.find(x=>x.w.id===w.id);if(task){task.baseline=!!states[w.id]?.paperBaseline;task.initialBaseline=!!states[w.id]?.paperBaselineInitial;}});if(returning||pending.length)return tasks;
const p=options.policy||policy(events,date,newLimit,states,cap);
const introduced=today.filter(e=>e.kind==='introduced').length;
const due=eligible.filter(w=>{const s=states[w.id];return s&&!s.paperPending&&s.due!=null&&s.due<=t;}).sort((a,b)=>{const x=states[a.id],y=states[b.id],urgency=(t-y.due)/Math.max(1,y.plannedInterval||1)-(t-x.due)/Math.max(1,x.plannedInterval||1),forget=Number(!!y.easyForget)-Number(!!x.easyForget),proximity=options.levelProximityReviews===false?0:Math.abs(a.level-level)-Math.abs(b.level-level);return urgency||forget||proximity||x.due-y.due||a.id.localeCompare(b.id);});
const needsReview=w=>states[w.id].status!=='stable'&&!states[w.id].baselineFamiliar||states[w.id].easyForget;
const dueWork=due.filter(needsReview).length+today.filter(e=>e.kind==='answer'&&e.source==='scheduled_review').length;
const reserveReview=Math.min(dueWork,Math.ceil(cap*(time?.lateNew?2/3:1/2)));
const freshLimit=options.prioritizeFresh?Math.min(p.newLimit,cap-reserveReview):p.newLimit;
if(options.prioritizeFresh&&freshLimit>0)addFresh(p.rate==null||p.rate>=.8?freshLimit:Math.min(freshLimit,1));
if(options.prioritizeFresh){
 const scope=require('./catalog').standard2025.scopeById;
 const ready=w=>{const s=states[w.id];return !s.easyForget&&s.v3Successes>=(s.targetSuccesses||2)-1&&(s.delayed30||s.lastAnswered&&t-epoch(s.lastAnswered)>=30);};
 const priority=due.filter(needsReview).sort((a,b)=>Number(scope[a.id]==='x')-Number(scope[b.id]==='x')||Number(!!ready(b))-Number(!!ready(a))||Number(!!states[b.id].easyForget)-Number(!!states[a.id].easyForget));
 priority.slice(0,Math.max(0,reserveReview-today.filter(e=>e.kind==='answer'&&e.source==='scheduled_review').length)).forEach(w=>add(w,'review','优先巩固到期的高考核心词与接近记牢的词'));
}
due.filter(w=>states[w.id].easyForget).forEach(w=>add(w,'review','反复遗忘，先找回熟悉感'));
if(!options.prioritizeFresh)addAssessments(Infinity);
protect=true;due.filter(w=>(states[w.id].status!=='stable'&&!states[w.id].baselineFamiliar)||states[w.id].easyForget).forEach(w=>add(w,'review','已到复习日期，按逐词证据巩固'));
 eligible.filter(w=>states[w.id]?.contextNeedsReview&&states[w.id].contextDue<=t).forEach(w=>{if(!tasks.some(x=>x.w.id===w.id)){add(w,'context','重新理解这个词的常见用法');const task=tasks.find(x=>x.w.id===w.id);if(task)task.questionType='context';}});
const quota=options.baseQuota??(p.initialBase?7:p.baseQuota),baseDone=today.filter(e=>String(e.source||'').startsWith('baseline_')).length;
 const baselineCandidates=startFit.baseline(eligible,states,level,options.topicIds),baselineCount=Math.max(0,quota-baseDone);let selectedBaseline=baselineCandidates.slice(0,baselineCount);
 const bands=Array.isArray(options.baselineBands)?options.baselineBands:baselineBands(events,baselineCount,p.initialBase);
 if(bands.length)selectedBaseline=chooseBaseline(baselineCandidates,level,bands.slice(0,baselineCount));
protect=false;
function addFresh(limit){
 let remaining=limit-introduced-tasks.filter(t=>t.new).length,high=0;
 const maxHigh=time?remaining:Math.ceil(remaining/2);
 for(const w of startFit.fresh(eligible.filter(w=>!taskUnits.has(unit(w))),states,level,options.topicIds,words)){
  if(remaining<=0||!left)break;
  if(w.level>=level+2&&high>=maxHigh)continue;
  const before=left;
  add(w,'new','围绕起点与薄弱词向目标拓展');
  if(left<before){remaining--;if(w.level>=level+2)high++;}
 }
}
addFresh(freshLimit);
reserve=0;
due.filter(w=>states[w.id].status!=='stable'&&!states[w.id].baselineFamiliar).forEach(w=>add(w,'review','按剩余时间继续巩固'));
if(time&&!p.recovery&&!options.prioritizeFresh)addFresh(time.newFillLimit??p.newLimit);
 selectedBaseline.forEach(w=>{add(w,'baseline','验证起点附近的旧词；猜答或错答再进入完整复习');const task=tasks.find(x=>x.w.id===w.id);if(task)task.initialBaseline=!!p.initialBase;});
const scope=require('./catalog').standard2025.scopeById;
const overdueRisk=w=>{
 const s=states[w.id], overdue=t-s.due;
 const grace=Math.max(scope[w.id]==='x'?14:7,Math.ceil((s.plannedInterval||30)*.15));
 const stagger=options.prioritizeFresh?Array.from(w.id).reduce((sum,ch)=>sum+ch.charCodeAt(0),0)%7:0;
 return overdue/(grace+stagger);
};
const maintenance=due.filter(w=>!needsReview(w)&&(!options.prioritizeFresh||overdueRisk(w)>=1))
 .sort((a,b)=>Number(scope[a.id]==='x')-Number(scope[b.id]==='x')||overdueRisk(b)-overdueRisk(a));
const maintenanceDone=today.filter(e=>e.source==='scheduled_review'&&
 (e.maintenance===true||e.maintenance===undefined&&byId.has(e.entry_id)&&states[e.entry_id]&&!needsReview(byId.get(e.entry_id)))).length;
const maintenanceLimit=options.prioritizeFresh?Math.max(0,Math.ceil(cap*(time?.lateNew?.2:.1))-maintenanceDone):maintenance.length;
const beforeMaintenance=tasks.length;
for(const w of maintenance){
 if(tasks.length-beforeMaintenance>=maintenanceLimit)break;
 add(w,'review','已答稳的词，低频抽查');
 if(tasks.length>beforeMaintenance&&tasks.at(-1).w.id===w.id)tasks.at(-1).maintenance=true;
}
function addAssessments(limit){
 let added=0;
 for(const id of options.assessmentIds||[]){
  if(added>=limit||!left)break;
  const w=byId.get(id);
  if(!w||used.has(id)||usedUnits.has(unit(w))||taskUnits.has(unit(w)))continue;
  const before=left;
  add(w,options.assessmentTypes?.[id]==='context'?'context':'assessment','阶段检验：独立检查学过的词');
  if(left<before){tasks.at(-1).standaloneAssessment=true;added++;}
 }
}
if(options.prioritizeFresh){
 const done=today.filter(e=>e.standaloneAssessment===true).length;
 addAssessments(Math.max(0,2-done));
}
return tasks;}
function reviewChoices(w,words,seed=''){
 const normalize=s=>String(s).replace(/[\s，；、;（）()]/g,'');
 const chunks=s=>new Set((String(s).match(/[\u4e00-\u9fff]{2,}/g)||[]).flatMap(x=>Array.from({length:Math.max(0,x.length-1)},(_,i)=>x.slice(i,i+2))));
 const own=chunks(w.meaning),choices=[{id:w.id,text:w.meaning}],seen=new Set([normalize(w.meaning)]);
 const start=Array.from(w.id+seed).reduce((n,c)=>n+c.charCodeAt(0),0)%words.length;
 for(let i=0;i<words.length&&choices.length<4;i++){
 const other=words[(start+i*37)%words.length],text=normalize(other.meaning);
 if(other.word.toLowerCase()===w.word.toLowerCase()||seen.has(text)||text.includes(normalize(w.meaning))||normalize(w.meaning).includes(text)||[...chunks(other.meaning)].some(x=>own.has(x)))continue;
 choices.push({id:other.id,text:other.meaning});seen.add(text);
 }
 if(choices.length<2)throw Error('本词暂缺可区分的选项');
 const offset=start%choices.length;return choices.slice(offset).concat(choices.slice(0,offset));
}

function buildPaperCycle(words,states,start,length,cap,newLimit,level=1,options={}){
 const canonical=new Map();for(const w of words){const key=unit(w),prev=canonical.get(key),a=states[w.id],b=prev&&states[prev.id];if(!prev||a&&a.status!=='unseen'&&(!b||b.status==='unseen'||(a.due??Infinity)<(b.due??Infinity)))canonical.set(key,w);}words=words.filter(w=>canonical.get(unit(w)).id===w.id);
 const first=epoch(start),days=[],firstShown=new Map(),lastShown=new Map(),planned=new Set(),sourceEvents=options.events||[],pattern=['near','near','near','near','near','near','near','next','next','far'];const chosen=new Set(),D=require('./dynamicPlan'),homeCount=options.acceptanceDays??options.planSettings?.futureHome??2,homeSeconds=options.planSettings?Array.from({length:homeCount},(_,i)=>{const weekday=new Date(iso(first+length+i)+'T00:00:00Z').getUTCDay();return Number(options.planSettings.byWeekday?.[weekday]??options.planSettings.minutes)*60;}).reduce((a,b)=>a+b,0):Infinity,uniqueLimit=Math.floor(homeSeconds/D.costs(sourceEvents).seconds.return);let baselineOffset=sourceEvents.filter(e=>e.kind==='answer'&&e.source==='baseline_review').length;
 function paperDue(w){if(firstShown.has(w.id)){const firstDay=firstShown.get(w.id),last=lastShown.get(w.id),offset=[1,3,7,14].find(n=>firstDay+n>last);return offset===undefined?Infinity:firstDay+offset;}const state=states[w.id];return state&&state.status!=='unseen'&&!state.paperPending&&state.due!=null&&!lastShown.has(w.id)?state.due:Infinity;}
 for(let i=0;i<length;i++){
  const t=first+i,date=iso(t),D=require('./dynamicPlan'),dp=options.planSettings?D.plan({words,states:{...states,...Object.fromEntries([...planned].map(id=>[id,{...states[id],status:'learning'}]))},events:sourceEvents,date,exam:options.exam,level,settings:options.planSettings}):null;let seconds=dp?Math.max(0,dp.budgetSeconds-D.spent(sourceEvents,date,dp.costs)):Infinity;const availableSeconds=seconds;function take(xs,kind){return xs.filter(w=>{const reservedUnique=dp?Math.min(Math.ceil(uniqueLimit*.6),dp.newLimit*(length-i)):0;if(!chosen.has(w.id)&&chosen.size>=(kind==='new'?uniqueLimit:uniqueLimit-reservedUnique))return false;const cost=dp?dp.costs[kind]:0;if(cost>seconds||kind==='review'&&dp&&seconds-cost<Math.min(dp.budgetSeconds*.45,dp.newLimit*dp.costs.new))return false;seconds-=cost;chosen.add(w.id);return true;});}const done=sourceEvents.filter(e=>e.date===date&&['answer','introduced','semester_contact'].includes(e.kind)),doneIds=new Set(done.map(e=>e.entry_id)),dailyCap=Math.max(0,(dp?dp.cap:cap)-done.length),dailyNew=Math.max(0,(dp?dp.newFillLimit:newLimit)-done.filter(e=>e.kind==='introduced').length),review=take(words.filter(w=>!doneIds.has(w.id)&&paperDue(w)<=t).sort((a,b)=>paperDue(a)-paperDue(b)||(firstShown.get(a.id)??-Infinity)-(firstShown.get(b.id)??-Infinity)).slice(0,dailyCap),'review'),reviewIds=review.map(w=>w.id),baselineIds=[],baselineInitialIds=[];
  review.forEach(w=>{if(!firstShown.has(w.id))firstShown.set(w.id,t);lastShown.set(w.id,t);planned.add(w.id);});
  const fresh=take(startFit.fresh(words.filter(w=>!doneIds.has(w.id)&&!planned.has(w.id)),states,level,[],words).slice(0,Math.min(!options.keepFinalNew&&options.exam&&epoch(options.exam)-t<=30?0:dailyNew,dailyCap-review.length)),'new');fresh.forEach(w=>{planned.add(w.id);firstShown.set(w.id,t);lastShown.set(w.id,t);});
  const baseDefault=i===0&&options.initialBase?7:(options.baseQuota??2),scope=require('./catalog').standard2025.scopeById,lowerPending=words.filter(w=>scope[w.id]!=='x'&&w.level<level&&!w.startingKnown&&startFit.unseen(states[w.id])&&!planned.has(w.id)).length,daysToCoverage=Math.max(1,options.exam?epoch(options.exam)-t-Math.min(30,Math.max(0,epoch(options.exam)-t-1)):length-i),baseQuota=Math.max(baseDefault,Math.ceil(lowerPending/daysToCoverage)),baseCount=Math.min(dp?dp.baseQuota:baseQuota,dailyCap-review.length-fresh.length),candidates=startFit.baseline(words.filter(w=>!planned.has(w.id)&&!doneIds.has(w.id)),states,level),bands=i===0&&options.initialBase?Array(baseCount).fill('near'):Array.from({length:baseCount},(_,j)=>pattern[(baselineOffset+j)%pattern.length]),base=take(chooseBaseline(candidates,level,bands),'baseline');
  base.forEach(w=>{planned.add(w.id);firstShown.set(w.id,t);lastShown.set(w.id,t);reviewIds.push(w.id);baselineIds.push(w.id);if(i===0&&options.initialBase)baselineInitialIds.push(w.id);});baselineOffset+=base.length;
  // When all unique words are allocated, keep a study day useful with an earlier paper word.
  if(!fresh.length&&!reviewIds.length&&dailyCap>0){
   const repeat=words.filter(w=>lastShown.has(w.id)&&lastShown.get(w.id)<t&&!doneIds.has(w.id))
    .sort((a,b)=>lastShown.get(a.id)-lastShown.get(b.id))[0];
   const cost=dp?dp.costs.review:0;
   if(repeat&&seconds>=cost){
    reviewIds.push(repeat.id);
    lastShown.set(repeat.id,t);
    seconds-=cost;
   }
  }
  days.push({index:i,date,onlineContacts:done.length,...(dp?{budgetSeconds:dp.budgetSeconds,estimatedSeconds:availableSeconds-seconds,plannerVersion:D.version}:{}),newIds:fresh.map(w=>w.id),reviewIds,baselineIds,baselineInitialIds});
 }
 return {start,end:iso(first+length-1),length,acceptanceCapacity:Number.isFinite(uniqueLimit)?uniqueLimit:null,days,ids:[...new Set(days.flatMap(d=>[...d.newIds,...d.reviewIds]))],status:'paper_planned',rule_version:'v4'};
}
module.exports={unit,policy,baselineBands,selectDaily,reviewChoices,buildPaperCycle};
