const D=require('./dynamicPlan'),Cat=require('./catalog'),{epoch,iso,reduceEvent}=require('./reduceEvent'),S=require('./scheduler'),P=require('./program');
function* simulate(states,total,from,until,cap,newLimit,cycles,schoolDays,homeDays,errorEvery,options){
 const days=epoch(until)-epoch(from);if(!Number.isInteger(days)||days<1||days>3650)throw Error('目标日期须在今天之后、十年以内');
 if(!Number.isInteger(schoolDays)||schoolDays<0||schoolDays>30||!Number.isInteger(homeDays)||homeDays<1||homeDays>14)throw Error('住校周期不正确');
 const absent=new Set(options.absentDates||[]);if([...absent].some(d=>!require('./studyCalendar').validDate(d)))throw Error('漏学日期不正确');
 const settings=D.normalize(options.planSettings),sim=JSON.parse(JSON.stringify(Cat.states(states,options.events||[]))),words=require('./personalGoal').pool(options.words||Cat.words,settings.goal,sim),initial=Cat.events(options.events||[]),events=JSON.parse(JSON.stringify(initial)),db={profile:{exam:until},settings,states:sim,events,cycles:JSON.parse(JSON.stringify(cycles||[])),dailyPlans:{},assessments:[],reports:[],interventions:[],rule_version:'v4'};
 const recent=initial.filter(e=>e.kind==='answer'&&e.correct!==undefined&&!e.assisted&&e.question_type!=='context').slice(-60),rate=options.successRate??(options.errorScenario==='conservative'?.65:options.useObserved&&recent.length>=10?recent.filter(e=>e.correct&&e.confidence==='sure').length/recent.length:errorEvery?1-1/errorEvery:1);
 if(!Number.isFinite(rate)||rate<0||rate>1)throw Error('模拟答稳率须在0到1之间');
 let heavyDays=0,seed=(options.seed??42)>>>0,contacts=0,peak=0,paperContacts=0,answers=0,sure=0,newIntroductions=0,maxWaiting=0,totalSeconds=0,maxDailySeconds=0;const checkpoints=[];
 const start=epoch(from),lastEnd=db.cycles.length?Math.max(...db.cycles.map(c=>epoch(c.end))):start-1,anchor=Math.max(start,lastEnd+1);
 for(let i=0;i<days;i++){
  const date=iso(start+i),t=start+i,school=t>=anchor&&schoolDays>0&&(t-anchor)%(schoolDays+homeDays)<schoolDays;
  if(absent.has(date)){checkpoints.push({date,absent:true});if(i%7===6)yield {day:i+1,days};continue;}
  const dp=D.plan({words,states:sim,events,date,exam:until,level:options.level||1,settings});let cycle=db.cycles.find(c=>c.start<=date&&c.end>=date),tasks=[];
  if(!cycle&&school&&!Object.values(sim).some(s=>s.paperPending)){cycle=S.buildPaperCycle(words,sim,date,Math.min(schoolDays,days-i),dp.cap,dp.newLimit,options.level||1,{exam:until,keepFinalNew:true,events,planSettings:settings,acceptanceDays:homeDays});db.cycles.push(cycle);}
  if(cycle){const sheet=cycle.days.find(d=>d.date===date);if(sheet){for(const id of [...sheet.newIds,...sheet.reviewIds])sim[id]=reduceEvent(sim[id],{kind:'paper_planned',date,day:t,paper_end:cycle.end,baseline:(sheet.baselineIds||[]).includes(id)});const n=sheet.newIds.length+sheet.reviewIds.length;contacts+=n;paperContacts+=n;peak=Math.max(peak,n);totalSeconds+=sheet.estimatedSeconds||0;maxDailySeconds=Math.max(maxDailySeconds,sheet.estimatedSeconds||0);}}
  else if(!school){P.startAssessment(db,words,date);const plan=P.freeze(db,words,date,dp.cap,dp.newLimit,options.level||1),active=db.assessments.find(a=>!a.completed),assessmentIds=active?active.items.filter(x=>!active.answers.some(a=>a.entry_id===x.id)).map(x=>x.id):[];
   tasks=S.selectDaily(words,sim,events,date,dp.cap,dp.newLimit,options.level||1,false,{prioritizeFresh:true,policy:plan.policy,baseQuota:dp.baseQuota,assessmentIds,assessmentTypes:Object.fromEntries((active?.items||[]).map(i=>[i.id,i.type])),time:{...dp,budgetSeconds:Infinity}});
   for(const task of tasks){const e={entry_id:task.w.id,date,day:t,kind:task.new?'introduced':'answer',maintenance:task.maintenance===true,standaloneAssessment:task.standaloneAssessment===true,budgetSeconds:task.budgetSeconds,source:task.baseline?'baseline_review':task.kind==='return'?'paper_acceptance':'scheduled_review',question_type:active?.items.find(x=>x.id===task.w.id)?.type||'recognition'};
    if(task.new)newIntroductions++;else{seed=(Math.imul(seed,1664525)+1013904223)>>>0;const correct=seed/4294967296<rate;Object.assign(e,{correct,confidence:correct?'sure':'unknown'});answers++;if(correct)sure++;}
    sim[e.entry_id]=reduceEvent(sim[e.entry_id],e);events.push(e);if(active&&assessmentIds.includes(e.entry_id)){active.answers.push(e);if(active.answers.length===active.items.length)active.completed=date;}
   }
   if(tasks.length>=40)heavyDays++;
   contacts+=tasks.length;peak=Math.max(peak,tasks.length);const used=tasks.reduce((n,t)=>n+t.budgetSeconds,0);totalSeconds+=used;maxDailySeconds=Math.max(maxDailySeconds,used);
   if(tasks.length>dp.cap)throw Error('模拟日词量超限');
  }
  maxWaiting=Math.max(maxWaiting,Object.values(sim).filter(s=>s.paperPending||s.due!=null&&s.due<=t).length);
  if(i===0||i===days-1||i%30===0)checkpoints.push({date,newLimit:dp.newLimit,requiredNew:dp.requiredNew,minutes:dp.minutes,requiredMinutes:dp.requiredMinutes,backlog:dp.backlog});
  if(events.length>1000)events.splice(0,events.length-300);if(i%7===6)yield {day:i+1,days};
 }
 const scope=Cat.standard2025.scopeById,core=words.filter(w=>scope[w.id]!=='x'),prior=core.filter(w=>w.level<(options.level||1)),active=core.filter(w=>w.level>=(options.level||1)),touched=w=>w.startingKnown||sim[w.id]&&sim[w.id].status!=='unseen'&&!sim[w.id].paperPending,stable=w=>sim[w.id]?.status==='stable'&&sim[w.id].lastObjective===true&&!sim[w.id].paperPending,count=(xs,fn)=>xs.filter(fn).length,cov=count(core,touched),ac=count(active,touched),pc=count(prior,touched),stableAll=count(words,stable),touchedAll=count(words,touched);
 const examDay=start+days;
 const recentlyVerified=w=>{const s=sim[w.id];return (stable(w)||s?.baselineFamiliar)&&s.lastResult==='sure_correct'&&s.lastAnswered&&examDay-epoch(s.lastAnswered)<=30&&!s.paperPending;};
 const longOverdue=w=>sim[w.id]?.due!=null&&examDay-sim[w.id].due>=30;
 return {heavyDays,recentVerifiedAtEnd:count(words,recentlyVerified),recentCoreAtEnd:count(core,recentlyVerified),longOverdueAtEnd:count(words,longOverdue),plannerVersion:D.version,targetUnits:words.length,days,reserve:0,newIntroductions,contacts,peak,paperContacts,stableAtEnd:stableAll,touchedAtEnd:touchedAll,unintroduced:words.length-touchedAll,dueAtEnd:Object.values(sim).filter(s=>s.paperPending||s.due!=null&&s.due<start+days).length,maxWaiting,successRate:rate,simulatedSureRate:answers?sure/answers:null,observedDaily:null,effectiveCap:null,totalEstimatedMinutes:Math.round(totalSeconds/60),maxDailySeconds,checkpoints,curriculum:{goal:3100,catalogUnits:core.length,covered:cov,remaining:core.length-cov,activeUnits:active.length,activeCovered:ac,activeRemaining:active.length-ac,priorUnits:prior.length,priorChecked:pc,priorUnverified:prior.length-pc,stable:count(core,stable),introduced:count(core,w=>!!sim[w.id]?.introducedAt),extensionStable:count(words.filter(w=>scope[w.id]==='x'),stable)},assumption:'按计划词量逐日模拟，学习用时为估算；合成作答不证明真实记忆成效'};
}
function forecast(...args){const g=simulate(...args);let step;do{step=g.next();}while(!step.done);return step.value;}
async function forecastAsync(...args){const g=simulate(...args);let step;do{if(args[10]?.cancelled?.())throw Error('测算已停止，已保存的学习记录保留');step=g.next();if(!step.done){args[10]?.onProgress?.(step.value);await new Promise(resolve=>setTimeout(resolve,0));}}while(!step.done);return step.value;}
module.exports={forecast,forecastAsync};
