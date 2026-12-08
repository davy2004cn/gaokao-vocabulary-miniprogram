const store=require('./store'),Cat=require('../core/catalog'),{words}=Cat;
const {reduceEvent,epoch,iso}=require('../core/reduceEvent');
const {selectDaily,reviewChoices,buildPaperCycle}=require('../core/scheduler');
const {progress}=require('../core/journey');
const C=require('../core/continuity');
const P=require('../core/program'),standard2025=Cat.standard2025,priorityIndex=new Map(words.map(w=>[w.id,w]));
function today(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function level(db){return db.trialLevel||db.assessment?.suggested_level||1;}
function priority(db){
 const seed=db.profile?.id||'local',rank=require('../core/rotation').ranks(words,seed),bank=require('../data/placement'),known=new Set((db.assessment?.answers||[]).filter(a=>a.confidence==='sure'&&bank.some(q=>q.id===a.id&&q.correct_index===a.choice)).map(a=>a.entry_id||bank.find(q=>q.id===a.id)?.entry_id));
 const start=level(db),weak=new Set((db.assessment?.weak_entry_ids||[]).map(Cat.canonical)),ordered=words.filter(w=>weak.has(w.id)),rest=[...rank.keys()].map(id=>priorityIndex.get(id)).filter(w=>!weak.has(w.id)).map(w=>known.has(w.id)?{...w,startingKnown:true}:w);
 const groups=[rest.filter(w=>w.level===start),rest.filter(w=>Math.abs(w.level-start)===1),rest.filter(w=>w.level<start-1),rest.filter(w=>w.level>start+1)],positions=[0,0,0,0],pattern=[0,0,0,1,0,0,2,0,1,0];
 while(ordered.length<words.length){let g=pattern[(ordered.length)%pattern.length];if(positions[g]>=groups[g].length)g=groups.findIndex((a,j)=>positions[j]<a.length);if(g<0)break;ordered.push(groups[g][positions[g]++]);}
 const weakOrdered=ordered.slice(0,weak.size),restOrdered=ordered.slice(weakOrdered.length),byLevel=new Map();for(const w of restOrdered){if(!byLevel.has(w.level))byLevel.set(w.level,[]);byLevel.get(w.level).push(w);}const merged=[...weakOrdered];for(const bucket of byLevel.values()){const core=bucket.filter(w=>standard2025.scopeById[w.id]!=='x'),extra=bucket.filter(w=>standard2025.scopeById[w.id]==='x');while(core.length||extra.length){for(let i=0;i<3&&core.length;i++)merged.push(core.shift());if(extra.length)merged.push(extra.shift());}}return require('../core/personalGoal').pool(merged,db.settings?.goal,Cat.states(db.states,db.events));
}
function settings(db){const D=require('../core/dynamicPlan'),s=D.normalize({futureSchool:0,futureHome:2,error:5,...db.settings});for(const [key,max,min]of [['futureSchool',30,0],['futureHome',14,1]]){s[key]=+s[key];if(!Number.isInteger(s[key])||s[key]<min||s[key]>max)throw Error('请检查住校周期设置');}return s;}
function queue(db,date=today(),returning=false,{persist=true}={}){
 // Paper schedules do not block voluntary online learning.
 const effective=Cat.view(db);effective.events=[...effective.events,...require('../core/dynamicPlan').practiceEvents(db)];const D=require('../core/dynamicPlan'),config=settings(db),calculated=D.plan({words:priority(db),states:effective.states,events:effective.events,date,exam:db.profile.exam,level:level(db),settings:config});config.cap=calculated.cap;config.newcap=calculated.newLimit;const dateBefore=db.dailyPlans?.[date],assessmentCount=db.assessments?.length||0;P.migrate(db);P.startAssessment(db,words,date);const ordered=priority(db),plan=P.freeze(db,ordered,date,config.cap,config.newcap,level(db));
 const changedRules=plan.time?.version!==D.version;
 if(changedRules){plan.time=calculated;plan.policy=require('../core/scheduler').policy(effective.events.filter(e=>e.date<date),date,calculated.newLimit,effective.states,calculated.cap);}config.cap=plan.time.cap;config.newcap=plan.time.newLimit;if(persist&&(changedRules||dateBefore!==plan||assessmentCount!==db.assessments.length))store.save(db);
 const plannedBaseQuota=plan.time.baseQuota,extra=require('./optionalStudy').allowance(db,date,config),extraNew=plan.policy.recovery?0:extra.newWords,dailyPolicy={...plan.policy,newLimit:Math.min(config.newcap,plan.policy.newLimit)+extraNew},time={...plan.time,budgetSeconds:plan.time.budgetSeconds+(extra.seconds||0)};
 const session=db.assessments.find(a=>!a.completed),assessmentIds=session?session.items.filter(i=>!session.answers.some(a=>a.entry_id===i.id)).map(i=>i.id):[];
 const topicIds=new Set(plan.topic?.ids||[]);if(plan.topic)ordered.sort((a,b)=>Number(topicIds.has(b.id))-Number(topicIds.has(a.id)));
 let tasks=selectDaily(ordered,effective.states,effective.events,date,Math.max(0,config.cap+extra.contacts-db.events.filter(e=>e.kind==='semester_contact'&&e.date===date).length),config.newcap,level(db),returning,{prioritizeFresh:true,policy:dailyPolicy,assessmentIds,assessmentTypes:Object.fromEntries((session?.items||[]).map(i=>[i.id,i.type])),topicIds:plan.topic?.ids||[],baseQuota:plannedBaseQuota,time:{...time,budgetSeconds:Infinity}});
 if(extra.contacts){
  const already=db.events.filter(e=>e.date===date&&e.optionalExtra&&["introduced","answer","semester_contact"].includes(e.kind)).length;
  let newRoom=extra.newWords-db.events.filter(e=>e.date===date&&e.optionalExtra&&e.kind==="introduced").length;
  tasks=tasks.filter(t=>!t.new||newRoom-->0).slice(0,Math.max(0,Math.min(3,extra.contacts-already)));
 }
 tasks=tasks.map(t=>({...t,lateNew:!!t.new&&time.lateNew,topic:topicIds.has(t.w.id)?plan.topic:null,assessmentId:assessmentIds.includes(t.w.id)?session?.id:null,questionType:session?.items.find(i=>i.id===t.w.id)?.type||t.questionType||'recognition'}));
 if(!tasks.length&&db.completionDays?.[date]?.needsContinuation&&db.events.some(e=>e.date===date&&['introduced','answer'].includes(e.kind))){C.sync(db,date,{complete:true});if(persist)store.save(db);}
 return {tasks,topic:plan.topic,assessment:session||null,policy:dailyPolicy,time};
}
function record(db,task,confidence,choice,date=today()){
 const latest=store.load(db.profile.id);if(latest&&(latest.updatedAt!==db.updatedAt||latest.events.length!==db.events.length))throw Error('学习记录已更新，请重新进入今天的学习');
 if(!task?.new&&!['sure','guess','unknown'].includes(confidence))throw Error('请选择确定、猜的或不认识');
 if(!task?.w||!words.some(w=>w.id===task.w.id))throw Error('词卡已失效');
 const valid=queue(db,date,task.returning).tasks.some(t=>t.w.id===task.w.id);
 if(!valid)throw Error('这张词卡已经完成或日期发生变化，请重新进入');
 const correct=!task.new&&confidence!=='unknown'&&choice===task.w.id,result=correct&&confidence==='sure'?'remember':confidence==='guess'?'uncertain':'unknown';
 const event={id:store.id(),lateIntroduction:!!task.lateNew,budgetSeconds:task.budgetSeconds,timingVersion:require('../core/dynamicPlan').version,...(Number.isFinite(task.activeSeconds)?{activeSeconds:Math.max(0,Math.min(300,task.activeSeconds))}:{}),entry_id:task.w.id,kind:task.new?'introduced':'answer',maintenance:task.maintenance===true,standaloneAssessment:task.standaloneAssessment===true,date,day:epoch(date),level_at_answer:task.w.level,source:task.assessmentId?'periodic_assessment':task.baseline?(task.initialBaseline?'baseline_initial':'baseline_review'):task.kind==='return'?'paper_acceptance':'scheduled_review',rule_version:'v4',question_type:task.questionType||'recognition',optionalExtra:!!db.extraStudy?.[date],topic_id:task.topic?.id||null,assessment_id:task.assessmentId||null};
 event.assisted=!task.new&&db.events.some(e=>e.kind==='hint_view'&&Cat.canonical(e.entry_id)===task.w.id&&e.date===date);
 if(!task.new)Object.assign(event,{correct,confidence,choice_id:confidence==='unknown'?null:choice,result:event.assisted&&correct&&confidence==='sure'?'assisted':result,question_version:task.questionType==='context'?require('../data/contexts')[task.w.id]?.id||'context-v3':'recognition-v3'});
 const next=store.clone(db);event.recovered=!task.new&&!event.assisted&&event.correct&&confidence==='sure'&&((db.states[task.w.id]?.lapses||0)>0||db.states[task.w.id]?.lastResult==='guess'||db.states[task.w.id]?.lastResult==='unknown');const previous=Cat.states(db.states,db.events)[task.w.id];event.delayed30Evidence=!task.new&&!event.assisted&&event.correct&&confidence==='sure'&&event.question_type!=='context'&&previous?.lastAnswered&&epoch(date)-epoch(previous.lastAnswered)>=30&&(!previous.lastHintAt||epoch(date)-epoch(previous.lastHintAt)>=30)&&(!previous.lastExposureAt||epoch(date)-epoch(previous.lastExposureAt)>=30);const selectedHint=P.hintFor(task.w,{...db,wordIndex:Object.fromEntries(words.map(w=>[w.id,w]))});event.hint_id=selectedHint.id;event.hint_version=selectedHint.version;
 if(task.assessmentId){const session=next.assessments.find(a=>a.id===task.assessmentId);const item=session?.items.find(i=>i.id===task.w.id);if(session&&item&&!session.answers.some(a=>a.entry_id===task.w.id)){const state=next.states[task.w.id]||{},recent=[state.lastAnswered,state.lastHintAt,state.lastExposureAt,state.introducedAt].filter(Boolean).sort().slice(-1)[0],gap=recent?epoch(date)-epoch(recent):item.gap+epoch(date)-epoch(session.start);session.answers.push({...event,sampledBand:item.band,band:gap>=30?'30天及以上':gap>=7?'7—29天':'1—6天',gap,target:item.target});if(session.answers.length===session.items.length)session.completed=date;}}
 if(selectedHint.intervention)next.interventions.push({date,entry_id:task.w.id,type:selectedHint.type,hint_id:selectedHint.id});
 next.events.push(event);next.states[task.w.id]=reduceEvent(previous,event);next.highestStation=Math.max(next.highestStation||0,progress(Cat.states(next.states,next.events),words).station);if(next.assessments.some(a=>a.completed===date)){const report=P.report(next,words,date);if(!next.reports.some(r=>r.id===report.id))next.reports.push(report);}const remaining=queue(next,date);C.sync(next,date,{complete:!remaining.blocked&&!remaining.tasks.length});store.save(next);Object.assign(db,next);return event;
}
function finishDay(db,date=today(),returning=false){const q=queue(db,date,returning);if(q.tasks.length||q.blocked)return C.view(db,date);const next=store.clone(db);const result=C.sync(next,date,{complete:!returning});store.save(next);Object.assign(db,next);return result;}
function noteHint(db,w,date=today()){if(db.events.some(e=>e.kind==='hint_view'&&e.entry_id===w.id&&e.date===date))return;const next=store.clone(db),hint=P.hintFor(w,{...db,wordIndex:Object.fromEntries(words.map(w=>[w.id,w]))}),e={id:store.id(),kind:'hint_view',entry_id:w.id,date,day:epoch(date),hint_id:hint.id,hint_version:hint.version,rule_version:'v4'};next.events.push(e);next.states[w.id]=reduceEvent(next.states[w.id],e);store.save(next);Object.assign(db,next);}
function paper(db,length,date=today(),preview=false){
 if(!Number.isInteger(length)||length<1||length>30)throw Error('请选择1至30天的住校日期范围');
 const existing=db.cycles.find(c=>c.start===date&&c.length===length);if(existing)return existing;
 const end=iso(epoch(date)+length-1);
 if(db.cycles.some(c=>date<=c.end&&end>=c.start))throw Error('已有重叠周期，请查看原材料');
 if(Object.values(Cat.states(db.states,db.events)).some(s=>s.paperPending))throw Error('上一周期仍有待验收词，请先完成返家验收');
 const next=store.clone(db),s=settings(db),D=require('../core/dynamicPlan'),dp=D.plan({words:priority(db),states:Cat.states(db.states,db.events),events:Cat.events(db.events),date,exam:db.profile.exam,level:level(db),settings:s});s.cap=dp.cap;s.newcap=dp.newLimit;const p=require('../core/scheduler').policy(db.events,date,s.newcap,db.states,s.cap),cycle={...buildPaperCycle(priority(db),Cat.states(db.states,db.events),date,length,s.cap,p.newLimit,level(db),{exam:db.profile.exam,keepFinalNew:true,planSettings:s,events:Cat.events(db.events),baseQuota:p.baseQuota,initialBase:p.initialBase}),id:store.id()},baselineIds=new Set(cycle.days.flatMap(d=>d.baselineIds||[])),baselineInitialIds=new Set(cycle.days.flatMap(d=>d.baselineInitialIds||[]));
 if(preview)return {...cycle,preview:true};
 for(const id of cycle.ids){const baseline=baselineIds.has(id),baselineInitial=baselineInitialIds.has(id),e={id:store.id(),entry_id:id,kind:'paper_planned',date,day:epoch(date),paper_end:cycle.end,cycle_id:cycle.id,baseline,baselineInitial};next.events.push(e);next.states[id]=reduceEvent(next.states[id],e);}
 next.cycles.push(cycle);store.save(next);Object.assign(db,next);return cycle;
}
function resumeOnline(db,date=today()){
 const active=db.cycles.find(c=>c.start<=date&&c.end>=date);
 if(!active)return false;
 const next=store.clone(db);
 next.cycles=next.cycles.filter(c=>c.id!==active.id);
 next.events=next.events.filter(e=>e.kind!=='paper_planned'||e.cycle_id!==active.id);
 for(const id of active.ids){
  const state=next.states[id];
  if(state?.paperPending&&state.plannedAt===active.start&&state.paperEnd===active.end){
   const {paperPending,paperBaseline,paperBaselineInitial,plannedAt,paperEnd,...kept}=state;
   next.states[id]=kept;
  }
 }
 if(next.dailyPlans)delete next.dailyPlans[date];
 store.save(next);Object.assign(db,next);return true;
}
function summary(db,date=today()){const daily=db.events.filter(e=>e.date===date&&['answer','introduced','semester_contact'].includes(e.kind)),q=queue(db,date);return {progress:{...progress(Cat.states(db.states,db.events),words),highestStation:Math.max(db.highestStation||0,progress(Cat.states(db.states,db.events),words).station)},level:level(db),completed:daily.length,newCount:daily.filter(e=>e.kind==='introduced').length,pending:Object.values(Cat.states(db.states,db.events)).filter(s=>s.paperPending).length,remaining:q.tasks.length,blocked:q.blocked||''};}
module.exports={catalog:Cat,continuity:C,finishDay,noteHint,program:P,words,today,level,priority,settings,queue,record,paper,resumeOnline,summary,reviewChoices};
