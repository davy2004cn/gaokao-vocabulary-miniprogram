const {epoch,recallRate,DEFAULT_SUCCESSES,RECOVERY_SUCCESSES,DELAYED_CHECK_DAYS}=require('./reduceEvent');
const version='dynamic-time-v4.2-21',MAX_MINUTES=180,DAILY_CARDS=10;
const defaults={new:60,review:15,baseline:12,context:30,return:20,practice:15};
function cardLimit(settings){return settings.pace==="extended"?20:DAILY_CARDS;}
function normalize(settings={}){
 const minutes=Number(settings.minutes??10);
 if(!Number.isFinite(minutes)||minutes<1||minutes>MAX_MINUTES)throw Error('请填写1—180分钟的每日可投入时间；较长安排请分段学习');
 const byWeekday={};
 for(const [key,value]of Object.entries(settings.byWeekday||{})){if(!/^[0-6]$/.test(key)||value===null||typeof value==='boolean'||String(value).trim()===''||!Number.isFinite(+value)||+value<0||+value>MAX_MINUTES)throw Error('每日可用时间不正确，请明确填写0—180分钟');byWeekday[key]=+value;}
 return {...settings,minutes,byWeekday,plannerVersion:version};
}
function type(e){return e.new||e.kind==='introduced'||e.kind==='new'?'new':e.kind==='return'||e.source==='paper_acceptance'?'return':e.question_type==='context'||e.questionType==='context'?'context':e.baseline||String(e.source||'').startsWith('baseline_')?'baseline':e.kind==='practice'?'practice':'review';}
function costs(events=[]){
 const result={...defaults},samples={};
 for(const key of Object.keys(result)){
  const xs=events.filter(e=>type(e)===key&&String(e.timingVersion||'').startsWith('dynamic-time-v4.2-')&&Number.isFinite(e.activeSeconds)&&e.activeSeconds>=2&&e.activeSeconds<=300).slice(-40).map(e=>e.activeSeconds).sort((a,b)=>a-b);
  samples[key]=xs.length;if(xs.length>=5)result[key]=Math.max(5,Math.min(180,xs[Math.floor(xs.length/2)]));
 }
 return {seconds:result,samples,estimated:Object.values(samples).some(n=>n<5)};
}
function spent(events,date,cost){return events.filter(e=>e.date===date&&['introduced','answer','semester_contact','practice'].includes(e.kind)).reduce((n,e)=>n+(Number.isFinite(e.budgetSeconds)&&e.budgetSeconds>0?Math.max(e.budgetSeconds,e.activeSeconds||0):cost[type(e)]),0);}
function plan({words,states={},events=[],date,exam,level=1,settings={},extraSeconds=0}){
 settings=normalize(settings);words=require('./personalGoal').pool(words,settings.goal,states);const calendar=require('./studyCalendar'),availability=calendar.capacity(settings,date,exam),day=epoch(date),deadline=epoch(exam),days=availability.days;
 if(!Number.isFinite(day)||!Number.isFinite(deadline))throw Error('学习日期或高考日期不正确');
 events=events.filter(e=>e.date<=date);const c=costs(events);
 const unseen=w=>!w.startingKnown&&(!states[w.id]||states[w.id].status==='unseen'&&!states[w.id].paperPending);
 const pending=words.filter(unseen),fresh=pending.filter(w=>w.level>=level),prior=pending.filter(w=>w.level<level);
 const observedRate=recallRate(events,date),rate=observedRate??.8;
 const futureDays=Math.max(1,availability.activeDays),memoryWindowDays=1+DELAYED_CHECK_DAYS,introductionEnd=days>memoryWindowDays?require('./reduceEvent').iso(deadline-memoryWindowDays):exam,introductionCapacity=calendar.capacity(settings,date,introductionEnd),minutes=availability.todayMinutes,budgetSeconds=Math.min(MAX_MINUTES*60,minutes*60+Math.max(0,extraSeconds)),requiredNew=minutes>0?Math.ceil(fresh.length*minutes/Math.max(1,introductionCapacity.minutes)):0;
 const expectedChecks=DEFAULT_SUCCESSES+(1-rate)*(RECOVERY_SUCCESSES-DEFAULT_SUCCESSES),futureCost=c.seconds.new+expectedChecks/Math.max(.3,rate)*c.seconds.review,priorWeight=prior.length*c.seconds.baseline,baseShare=fresh.length?Math.min(.5,priorWeight/Math.max(1,priorWeight+fresh.length*futureCost)):1,baseQuota=Math.min(2,Math.ceil(prior.length/futureDays),Math.floor(budgetSeconds*baseShare/c.seconds.baseline)),affordable=Math.floor(Math.max(0,budgetSeconds-baseQuota*c.seconds.baseline)/futureCost);
 let newLimit=days<=0?0:Math.min(requiredNew,Math.max(minutes>0&&fresh.length?1:0,affordable));
 const category={fragile:0,maintenance:0,paper:0};let unfinishedSeconds=0;
 for(const w of words){const s=states[w.id];if(!s)continue;if(s.paperPending){category.paper++;unfinishedSeconds+=c.seconds.return+(s.status==='unseen'&&!s.paperBaseline?expectedChecks/Math.max(.3,rate)*c.seconds.review:0);continue;}if(s.status==='unseen')continue;if(s.due!=null&&s.due<=day)category[s.status==='stable'||s.baselineFamiliar?'maintenance':'fragile']++;
  if(s.baselineFamiliar||s.status==='stable'){if(s.due!=null&&s.due<=deadline)unfinishedSeconds+=c.seconds.review;}
  else {const work=Math.max(0,(!s.lapses&&!s.baselinePromoted&&!s.easyForget&&!s.legacyEvidence?DEFAULT_SUCCESSES:Math.max(RECOVERY_SUCCESSES,s.targetSuccesses||0))-(s.v3Successes||0))/Math.max(.3,rate)*c.seconds.review;
   unfinishedSeconds+=work;
  }
 }
 const plannedNew=Math.min(newLimit,Math.max(1,Math.floor(budgetSeconds/c.seconds.new)));
 const remainingSeconds=Math.max(0,budgetSeconds-plannedNew*c.seconds.new);
 const limit=minutes>0?plannedNew+Math.floor(remainingSeconds/c.seconds.review):0;
 newLimit=Math.min(newLimit,limit);
 if(rate<.8)newLimit=Math.min(newLimit,Math.max(limit-category.fragile,1));
 const requiredSeconds=fresh.length*futureCost+prior.length*c.seconds.baseline+unfinishedSeconds,requiredMinutes=requiredSeconds/futureDays/60;
 return {version,date,days,activeDays:availability.activeDays,remainingBudgetMinutes:availability.minutes,introductionDays:introductionCapacity.activeDays,minutes,budgetSeconds,costs:c.seconds,samples:c.samples,estimated:c.estimated,cap:limit,newLimit,newFillLimit:newLimit,observedRate,baseQuota,requiredNew,memoryWindowDays,windowLimited:days<memoryWindowDays?fresh.length:0,requiredMinutes:Math.ceil(requiredMinutes*10)/10,requiredMinutesLow:Math.ceil(requiredMinutes*.8),requiredMinutesHigh:Math.ceil(requiredMinutes*1.3),overBudget:requiredSeconds>availability.minutes*60,gap:fresh.length,priorUnverified:prior.length,backlog:category,spentSeconds:spent(events,date,c.seconds),lateNew:days>0&&days<45,assumption:'逐词工作量初估；真实可达范围以逐日模拟为准，耗时样本不足使用估计'};
}
function fit(tasks,events,date,p){let seconds=Math.max(0,p.budgetSeconds-spent(events,date,p.costs));return tasks.filter(t=>{const cost=p.costs[type(t)];if(cost>seconds)return false;seconds-=cost;t.budgetSeconds=cost;return true;});}
function practiceEvents(db){return (db.practiceSessions||[]).flatMap(s=>(s.answers||[]).map(a=>({...a,kind:'practice',budgetSeconds:a.budgetSeconds||defaults.practice})));}
module.exports={DAILY_CARDS,cardLimit,practiceEvents,version,MAX_MINUTES,defaults,normalize,type,costs,spent,plan,fit};
