const DAY=86400000,epoch=d=>Math.floor(Date.parse(d+'T00:00:00Z')/DAY),iso=t=>new Date(t*DAY).toISOString().slice(0,10);
// Difficult words use shorter gaps; confidently recalled words move to a delayed check.
const INTERVALS=[3,7,30,60,120,240,365],BASELINE_INTERVALS=[30,90,180,365],DEFAULT_SUCCESSES=2,RECOVERY_SUCCESSES=4,MAX_SUCCESSES=6,DELAYED_CHECK_DAYS=30;
function reduceEvent(previous,event){
 const s={status:'unseen',step:0,lapses:0,due:null,paperPending:false,spacedSuccesses:0,...previous};
 if(event.kind==='paper_planned')return {...s,paperPending:true,paperBaseline:!!event.baseline,paperBaselineInitial:!!event.baselineInitial,plannedAt:event.date,paperEnd:event.paper_end??s.paperEnd};
 if(event.kind==='introduced')return {...s,status:'learning',introducedAt:s.introducedAt||event.date,due:event.day+1,targetSuccesses:s.targetSuccesses||DEFAULT_SUCCESSES,rule_version:'v4',phase:'introduced'};
 if(event.kind==='hint_view')return {...s,lastHintAt:event.date};
 if(event.kind!=='answer')return s;
 const objective=event.correct!==undefined,success=objective&&event.correct===true&&event.confidence==='sure'&&!event.assisted;
 const last=s.lastAnswered?epoch(s.lastAnswered):null,gap=last===null?null:event.day-last;
 if(event.question_type==='context')return {...s,lastExposureAt:event.date,contextLast:{date:event.date,correct:success},contextNeedsReview:!success,contextDue:success?null:event.day+1,paperPending:false};
 const base={...s,rule_version:'v4',paperPending:false,lastAnswered:event.date,lastObjective:objective,lastResult:success?'sure_correct':event.confidence==='guess'?'guess':'unknown'};
 // Confident answers to below-start-level spot checks enter sparse maintenance;
 // they are not counted as newly learned words or as full-cycle mastery.
 if(success&&(String(event.source||'').startsWith('baseline_')||s.baselineFamiliar)){
  const checks=(s.baselineChecks||0)+1,interval=BASELINE_INTERVALS[Math.min(checks-1,BASELINE_INTERVALS.length-1)];
  return {...base,status:'consolidating',phase:'baseline-familiar',baselineFamiliar:true,paperBaseline:false,paperBaselineInitial:false,baselineChecks:checks,step:0,due:event.day+interval,plannedInterval:interval,easyForget:false,recentResults:[...(s.recentResults||[]),true].slice(-3)};
 }
 if(event.assisted&&event.correct&&event.confidence==='sure')return {...base,status:s.status==='unseen'?'learning':s.status,lastObjective:false,lastResult:'assisted',lastExposureAt:event.date,due:event.day+1,phase:'prompted'};
 const promoted=s.baselineFamiliar||String(event.source||'').startsWith('baseline_')?{baselineFamiliar:false,baselinePromoted:true}:{};
 if(success&&(last===event.day||s.failedDate===event.date||event.assisted))return {...base,...promoted};
 if(success&&s.due!==null&&event.day<s.due)return {...base,...promoted,lastAnswered:s.lastAnswered,lastExposureAt:event.date,earlyCheckAt:event.date};
 const recent=[...(s.recentResults||[]),success].slice(-3),target=Math.min(MAX_SUCCESSES,Math.max(DEFAULT_SUCCESSES,s.targetSuccesses||DEFAULT_SUCCESSES));
 if(!success){
  const guess=event.correct===true&&event.confidence==='guess';
  return {...base,...promoted,status:'learning',phase:'fragile',delayed30:false,targetSuccesses:Math.min(MAX_SUCCESSES,Math.max(RECOVERY_SUCCESSES,target+1)),v3Successes:Math.max(0,(s.v3Successes||0)-1),step:Math.max(0,(s.step||0)-(guess?1:2)),lapses:(s.lapses||0)+1,due:event.day+1,recentResults:recent,failedDate:event.date,easyForget:recent.filter(v=>!v).length>=2||!!s.easyForget,recoverySuccesses:0};
 }
 let step=Math.min(INTERVALS.length-1,Math.max(0,s.step||0)),recovery=s.recoverySuccesses||0,easy=!!s.easyForget;
 if(easy){recovery++;if(recovery>=2){easy=false;step=0;}}
 const successes=(s.v3Successes||0)+(gap===null||gap>=1?1:0),delayed=!!s.delayed30||(gap>=30&&(!s.lastHintAt||event.day-epoch(s.lastHintAt)>=30)&&(!s.lastExposureAt||event.day-epoch(s.lastExposureAt)>=30));
 const clean=!s.lapses&&!s.baselinePromoted&&!easy&&!s.legacyEvidence;
 const required=clean?DEFAULT_SUCCESSES:Math.min(MAX_SUCCESSES,Math.max(RECOVERY_SUCCESSES,s.targetSuccesses||0)),stable=successes>=required&&delayed&&!easy;
 const interval=clean?Math.max(stable?60:DELAYED_CHECK_DAYS,INTERVALS[step]):INTERVALS[step];
 return {...base,...promoted,status:stable?'stable':'consolidating',phase:stable?'stable':'consolidating',step:easy?0:Math.min(INTERVALS.length-1,step+1),due:event.day+interval,plannedInterval:interval,targetSuccesses:required,v3Successes:successes,spacedSuccesses:successes,delayed30:delayed,easyForget:easy,recoverySuccesses:recovery,recentResults:recent};
}
function recallRate(events,date){
 const seen=new Set(),days=new Set();
 const answers=events.filter(e=>e.date<date&&e.kind==="answer"&&e.source==="scheduled_review"&&e.correct!==undefined&&!e.assisted&&e.question_type!=="context").slice(-60).filter(e=>{
  const key=e.date+"|"+e.entry_id;if(seen.has(key))return false;seen.add(key);days.add(e.date);return true;
 });
 return answers.length>=10&&days.size>=3?answers.filter(e=>e.correct&&e.confidence==="sure").length/answers.length:null;
}
module.exports={recallRate,DAY,epoch,iso,INTERVALS,BASELINE_INTERVALS,DEFAULT_SUCCESSES,RECOVERY_SUCCESSES,MAX_SUCCESSES,DELAYED_CHECK_DAYS,reduceEvent};
