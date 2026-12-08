const {reduceEvent,epoch,iso}=require("./reduceEvent");
const {selectDaily,buildPaperCycle,policy}=require("./scheduler");
const P=require('./program');
function forecast(states,total,from,until,cap,newLimit,cycles=[],schoolDays=5,homeDays=2,errorEvery=5,options={}){
 if(!options.legacyCounts)return require('./dynamicForecast').forecast(states,total,from,until,cap,newLimit,cycles,schoolDays,homeDays,errorEvery,{...options,planSettings:options.planSettings||{minutes:10}});
 const start=epoch(from),days=epoch(until)-start;
 if(!Number.isInteger(days)||days<1||days>3650)throw Error('目标日期须在当前日期之后、十年以内');
 if(!Number.isInteger(cap)||cap<1||cap>20||!Number.isInteger(newLimit)||newLimit<0||newLimit>20||!Number.isInteger(schoolDays)||schoolDays<0||schoolDays>30||!Number.isInteger(homeDays)||homeDays<1||homeDays>14)throw Error('每天最多安排20次，新词数不能超过20，请检查计划设置');
 const Cat=require('./catalog');states=Cat.states(states,options.events||[]);const sim=JSON.parse(JSON.stringify(states)),level=options.level||1,initialEvents=Cat.events(options.events||[]),events=JSON.parse(JSON.stringify(initialEvents)),reserve=Math.min(days-1,30);
 const words=options.words||[...Object.keys(states).map(id=>({id,level})),...Array.from({length:Math.max(0,total-Object.keys(states).length)},(_,i)=>({id:'future-'+i,level}))];
 const frozen=JSON.parse(JSON.stringify(cycles)).map(c=>({...c,ids:[...new Set(c.ids.map(Cat.canonical))],days:c.days.map(d=>({...d,newIds:[...new Set(d.newIds.map(Cat.canonical))],reviewIds:[...new Set(d.reviewIds.map(Cat.canonical))],baselineIds:(d.baselineIds||[]).map(Cat.canonical),baselineInitialIds:(d.baselineInitialIds||[]).map(Cat.canonical)}))})),lastEnd=frozen.length?Math.max(...frozen.map(c=>epoch(c.end))):start-1,anchor=Math.max(start,lastEnd+1);
 const simdb={states:sim,events,cycles:frozen,rule_version:'v4',dailyPlans:{},assessments:JSON.parse(JSON.stringify(options.assessments||[])),reports:[],interventions:[]};
 let serial=0,contacts=0,peak=0,paperContacts=0,errors=0,maxWaiting=0,newIntroductions=0,randomState=(0x6d2b79f5^(level*2654435761)^(days*2246822519)^(cap*3266489917))>>>0;
 const observed=initialEvents.filter(e=>e.kind==='answer'&&e.correct!==undefined&&!e.assisted&&e.question_type!=='context').slice(-60),observedRate=observed.length>=10?observed.filter(e=>e.correct&&e.confidence==='sure').length/observed.length:null;
 const past=initialEvents.filter(e=>['answer','introduced'].includes(e.kind)&&epoch(e.date)<start),firstPast=past.length?Math.min(...past.map(e=>epoch(e.date))):start;
 const cadenceDays=Math.min(14,start-firstPast),recentContacts=past.filter(e=>epoch(e.date)>=start-cadenceDays).length;
 const observedDaily=schoolDays===0&&cadenceDays>=3?recentContacts/cadenceDays:null;
 const effectiveCap=options.useObserved&&observedDaily!==null?Math.max(1,Math.min(cap,Math.ceil(observedDaily))):cap;
 const successRate=options.errorScenario==='conservative'?.65:options.useObserved&&observedRate!==null?observedRate:errorEvery?1-1/errorEvery:1;
 for(let i=0;i<days;i++){
 const t=start+i,date=iso(t),endReserve=i>=days-reserve;
 let cycle=frozen.find(c=>epoch(c.start)<=t&&epoch(c.end)>=t);
 const onSchool=t>=anchor&&schoolDays>0&&(t-anchor)%(schoolDays+homeDays)<schoolDays;
 if(!cycle&&onSchool&&!Object.values(sim).some(s=>s.paperPending)){
 const length=Math.min(schoolDays,days-i);
 const paperPolicy=policy(events,date,endReserve&&!options.keepFinalNew?0:newLimit,sim,effectiveCap);cycle=buildPaperCycle(words,sim,date,length,effectiveCap,endReserve&&!options.keepFinalNew?0:paperPolicy.newLimit,level,{exam:until,keepFinalNew:!!options.keepFinalNew,events,baseQuota:paperPolicy.baseQuota,initialBase:paperPolicy.initialBase});frozen.push(cycle);
 }
 if(cycle){
 const sheet=cycle.days.find(d=>d.date===date);
 if(sheet)for(const id of [...new Set([...sheet.reviewIds,...sheet.newIds])].slice(0,effectiveCap)){
 sim[id]=reduceEvent(sim[id],{kind:'paper_planned',day:t,date,paper_end:cycle.end,baseline:(sheet.baselineIds||[]).includes(id),baselineInitial:(sheet.baselineInitialIds||[]).includes(id)});paperContacts++;
 }
 const count=sheet?[...new Set([...sheet.reviewIds,...sheet.newIds])].slice(0,cap).length:0;contacts+=count;peak=Math.max(peak,count);
 }else if(!onSchool){
 // 与线上实际调度共用选择器和状态更新；前一日未完成也受当天容量约束。
 P.startAssessment(simdb,words,date);const lim=endReserve&&!options.keepFinalNew?0:newLimit,plan=P.freeze(simdb,words,date,effectiveCap,lim,level),active=simdb.assessments.find(a=>!a.completed),ids=active?active.items.filter(i=>!active.answers.some(a=>a.entry_id===i.id)).map(i=>i.id):[],ordered=words.slice();if(plan.topic){const set=new Set(plan.topic.ids);ordered.sort((a,b)=>Number(set.has(b.id))-Number(set.has(a.id)));}
 const fit=require('./startFit'),scope=Cat.standard2025.scopeById,lowerCorePending=words.filter(w=>scope[w.id]!=='x'&&w.level<level&&!w.startingKnown&&fit.unseen(sim[w.id])).length,coverageDays=Math.max(1,days-i-reserve),baseQuota=Math.max(plan.policy.initialBase?7:plan.policy.baseQuota,Math.ceil(lowerCorePending/coverageDays));
 const tasks=selectDaily(ordered,sim,events,date,effectiveCap,lim,level,false,{policy:plan.policy,assessmentIds:ids,topicIds:plan.topic?.ids||[],baseQuota});
 for(const task of tasks){let e={entry_id:task.w.id,day:t,date,question_type:active?.items.find(i=>i.id===task.w.id)?.type||task.questionType||'recognition',source:task.baseline?(task.initialBaseline?'baseline_initial':'baseline_review'):task.kind,kind:task.new?'introduced':'answer'};
 if(task.new)newIntroductions++;else{serial++;randomState=(Math.imul(randomState,1664525)+1013904223)>>>0;const wrong=randomState/4294967296>=successRate;Object.assign(e,{correct:!wrong,confidence:wrong?'unknown':'sure',result:wrong?'unknown':'remember'});if(wrong)errors++;}
 if(active&&ids.includes(e.entry_id)){active.answers.push({...e});if(active.answers.length===active.items.length)active.completed=date;}
 sim[e.entry_id]=reduceEvent(sim[e.entry_id],e);events.push(e);
 }
 // 选择器只需要近期记录，避免多年预测无限增长。
 if(events.length>1000)events.splice(0,events.length-200);
 contacts+=tasks.length;peak=Math.max(peak,tasks.length);
 }
 maxWaiting=Math.max(maxWaiting,Object.values(sim).filter(s=>s.paperPending||s.due!=null&&s.due<=t).length);
 }
 const ss=Object.values(sim),touched=ss.filter(s=>s.status!=='unseen').length,scope=Cat.standard2025.scopeById,coreWords=words.filter(w=>scope[w.id]!=='x'),coreStartingKnown=coreWords.filter(w=>w.startingKnown).length,coreTouched=coreWords.filter(w=>w.startingKnown||sim[w.id]&&sim[w.id].status!=='unseen'&&!sim[w.id].paperPending).length,activeCore=coreWords.filter(w=>w.level>=level),priorCore=coreWords.filter(w=>w.level<level),activeCovered=activeCore.filter(w=>w.startingKnown||sim[w.id]&&sim[w.id].status!=='unseen'&&!sim[w.id].paperPending).length,priorChecked=priorCore.filter(w=>w.startingKnown||sim[w.id]&&sim[w.id].status!=='unseen'&&!sim[w.id].paperPending).length,coreStable=coreWords.filter(w=>sim[w.id]?.status==='stable'&&!sim[w.id].paperPending&&sim[w.id].lastObjective===true).length,coreIntroduced=coreWords.filter(w=>sim[w.id]?.introducedAt).length,extensionStable=words.filter(w=>scope[w.id]==='x'&&sim[w.id]?.status==='stable'&&!sim[w.id].paperPending&&sim[w.id].lastObjective===true).length;
 return {targetUnits:words.length,days,reserve,initialPaperPending:Object.values(states).filter(s=>s.paperPending).length,initialStable:Object.values(states).filter(s=>s.status==='stable').length,newIntroductions,unintroduced:Math.max(0,total-touched),stableAtEnd:ss.filter(s=>s.status==='stable'&&!s.paperPending).length,baselineFamiliar:ss.filter(s=>s.baselineFamiliar).length,baselinePromoted:ss.filter(s=>s.baselinePromoted).length,dueAtEnd:ss.filter(s=>s.paperPending||s.due!=null&&s.due<start+days).length,peak,contacts,paperContacts,errors,maxWaiting,frozenCycles:cycles.length,touchedAtEnd:touched,curriculum:{goal:3100,catalogUnits:coreWords.length,startingKnown:coreStartingKnown,covered:coreTouched,remaining:Math.max(0,coreWords.length-coreTouched),activeUnits:activeCore.length,activeCovered,activeRemaining:Math.max(0,activeCore.length-activeCovered),priorUnits:priorCore.length,priorChecked,priorUnverified:Math.max(0,priorCore.length-priorChecked),introduced:coreIntroduced,stable:coreStable,extensionStable},observedAnswers:observed.length,observedDaily,effectiveCap,successRate,simulatedSureRate:serial?(serial-errors)/serial:null,reviewAttempts:serial,assumption:observedRate!==null&&options.useObserved?'近期客观作答表现':'可复现均匀伪随机答题情景'};
}
function recommendLoad(states,total,from,until,cap,newLimit,events=[],options={}){
 if(!options.legacyCounts){options={...options,planSettings:options.planSettings||{minutes:10}};const p=require('./dynamicPlan').plan({words:options.words||[],states,events,date:from,exam:until,level:options.level,settings:options.planSettings});return {...p,recommendedMinutes:p.requiredMinutesHigh,requiredNew:p.requiredNew,recommendedNew:p.newLimit,overLimit:p.overBudget,estimateOnly:true};}
 const days=epoch(until)-epoch(from),reserve=Math.min(Math.max(0,days-1),30),deadline=epoch(until),today=epoch(from),learningDays=Math.max(1,days-reserve);
 const level=options.level||1,all=options.words||[],scope=require('./catalog').standard2025.scopeById,core=all.filter(w=>scope[w.id]!=='x'),target=all.length?(options.goal==='core'?core:all).filter(w=>(w.level>=level||states[w.id]?.baselinePromoted)&&!w.startingKnown):Object.keys(states).map(id=>({id,level})),seen=target.filter(w=>states[w.id]&&states[w.id].status!=='unseen'),unseenWords=target.filter(w=>!states[w.id]||states[w.id].status==='unseen'),unseen=unseenWords.length,lowerPending=all.filter(w=>scope[w.id]!=='x'&&w.level<level&&!w.startingKnown&&(!states[w.id]||states[w.id].status==='unseen'||states[w.id].paperPending)).length;
 const recent=events.filter(e=>e.kind==='answer'&&e.correct!==undefined&&!e.assisted&&e.question_type!=='context').slice(-60),rate=recent.length>=10?recent.filter(e=>e.correct&&e.confidence==='sure').length/recent.length:.8;
 const requiredNew=Math.max(0,Math.ceil(unseen/learningDays));
 const baselineBudget=lowerPending;
 const targetFor=rate=>unseen*(1+4/Math.max(.3,rate))+seen.reduce((n,w)=>{const s=states[w.id],due=s.due==null?Infinity:s.due;if(s.baselineFamiliar)return n+(due<=deadline?1:0);const success=s.v3Successes||s.spacedSuccesses||0,required=s.targetSuccesses||4;if(s.status==='stable'){if(due>deadline)return n;return n+1;}return n+Math.max(0,required-success)/Math.max(.3,rate);},0)+baselineBudget;
 const workloadLower=Math.ceil(targetFor(1)/learningDays),workloadUpper=Math.ceil(targetFor(Math.min(rate,.65))/learningDays),recommendedLoad=Math.ceil(targetFor(rate)/learningDays),tiers=[10,15,20],recommendedCap=Math.min(20,Math.max(cap,tiers.find(n=>n>=recommendedLoad)||20)),recommendedNew=Math.min(recommendedCap,20,Math.max(newLimit,requiredNew));
 return {recommendedNew,recommendedCap,requiredNew,baselineChecksRequired:lowerPending,workloadLower,workloadUpper,unseen,rate,observed:recent.length,estimateOnly:true,overLimit:workloadUpper>20,hardCap:20,regularTarget:10,loadEstimate:recommendedLoad};
}

module.exports={forecast,recommendLoad};

