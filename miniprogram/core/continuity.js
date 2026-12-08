const {epoch,iso}=require('./reduceEvent');
const DEFINITIONS=[['day-1','开始积累',1],['day-7','七天积累',7],['day-14','十四天积累',14],['day-28','二十八天积累',28]];
function realEvents(db,date){return db.events.filter(e=>['introduced','answer'].includes(e.kind)&&e.date<=date);}
function makeupOffer(db,date,dates){
 const used=db.streakMakeups||[],day=epoch(date),missed=iso(day-1);
 if(!dates.includes(date)||dates.includes(missed)||!dates.includes(iso(day-2)))return null;
 if(used.some(item=>item.day===missed)||used.filter(item=>item.claimed.slice(0,7)===date.slice(0,7)).length>=3)return null;
 return missed;
}
function streak(dates,date){
 let longest=0,run=0,previous=null;
 for(const value of dates){
  const day=epoch(value);
  run=previous!==null&&day===previous+1?run+1:1;
  longest=Math.max(longest,run);previous=day;
 }
 return {current:previous!==null&&epoch(date)-previous<=1?run:0,longest};
}
function view(db,date){const events=realEvents(db,date),dates=[...new Set(events.map(e=>e.date))].sort(),today=events.filter(e=>e.date===date),before=dates.filter(d=>d<date),cycle=db.cycles.find(c=>c.start<=date&&c.end>=date),gap=before.length?epoch(date)-epoch(before[before.length-1]):0;
const restored=today.filter(e=>e.kind==='answer'&&e.correct&&e.confidence==='sure'&&e.recovered).length;
const awards=(db.achievements||[]).filter(a=>a.date<=date),unseen=awards.filter(a=>a.date===date);
let achievement=unseen[0]?.title||'',message=restored?'你独立答对了 '+restored+' 个之前不熟悉的词。':today.length?'今天完成了 '+today.length+' 次学习，记录已保存。':'从今天的一小份积累开始。';
const makeup=makeupOffer(db,date,dates),streakDates=[...new Set([...dates,...(db.streakMakeups||[]).filter(item=>item.claimed<=date).map(item=>item.day)])].sort();
const makeupReady=!!makeup&&(db.makeupSessions||[]).some(s=>s.date===date&&s.forDay===makeup&&Array.isArray(s.ids)&&(s.ids.length>0||Array.isArray(s.newIds))&&s.answers?.length===s.ids.length);
return {makeup,makeupReady,streak:streak(streakDates,date),days:dates.length,weekDays:dates.filter(d=>epoch(date)-epoch(d)<7).length,dates,week:Array.from({length:7},(_,i)=>{const day=epoch(date)-6+i;return {date:new Date(day*86400000).toISOString().slice(5,10),studied:dates.some(d=>epoch(d)===day)};}),restored,message,achievement,awards:awards.slice().reverse(),recovery:!cycle&&gap>=7,returning:!cycle&&gap>1,cycle:cycle||null,completed:!!db.completionDays?.[date]&&!db.completionDays[date].needsContinuation,completionLabel:db.completionDays?.[date]?.needsContinuation?'计划已调整，继续今天安排':db.completionDays?.[date]?(db.extraStudy?.[date]?'今天基础安排已完成':'已完成当天安排'):today.length?'有学习记录':'今天尚未开始',nextMilestone:DEFINITIONS.find(d=>d[2]>dates.length)?.[2]||null};}
function sync(db,date,{complete=false}={}){db.achievements=db.achievements||[];db.completionDays=db.completionDays||{};const dates=[...new Set(realEvents(db,date).map(e=>e.date))].sort();function add(id,title,day,evidence){if(!db.achievements.some(a=>a.id===id))db.achievements.push({id,title,date:day,evidence,version:'continuity-1'});}
for(const [id,title,n]of DEFINITIONS)if(dates.length>=n)add(id,title,dates[n-1],{learningDays:n});
const topicDays=[...new Set(db.events.filter(e=>e.topic_id&&e.date<=date).map(e=>e.date))];for(const d of topicDays){const items=db.events.filter(e=>e.date===d&&e.topic_id);if(new Set(items.map(e=>e.entry_id)).size>=3&&db.completionDays[d]){add('first-topic','第一次完成专题学习',d,{entryIds:[...new Set(items.map(e=>e.entry_id))]});break;}}
const check=(db.assessments||[]).find(a=>a.completed&&a.completed<=date);if(check)add('first-check','第一次完成阶段检验',check.completed,{assessmentId:check.id});
const accepted=db.cycles.find(c=>c.end<date&&c.ids.length&&c.ids.every(id=>db.events.some(e=>e.kind==='answer'&&require('./catalog').canonical(e.entry_id)===require('./catalog').canonical(id)&&e.date>c.end&&e.date<=date)));if(accepted)add('first-return','第一次完成返家验收',date,{cycleId:accepted.id});
const retained=db.events.find(e=>e.kind==='answer'&&e.date<=date&&e.delayed30Evidence);if(retained)add('first-30','第一次获得30天延迟识别证据',retained.date,{eventId:retained.id});
if(complete&&realEvents(db,date).some(e=>e.date===date))db.completionDays[date]={at:date,version:'continuity-2',signature:db.dailyPlans?.[date]?.signature,needsContinuation:false};
// Topic completion is evaluated again after today's completion marker is written.
if(complete){const entries=db.events.filter(e=>e.date===date&&e.topic_id);if(new Set(entries.map(e=>e.entry_id)).size>=3)add('first-topic','第一次完成专题学习',date,{entryIds:[...new Set(entries.map(e=>e.entry_id))]});}
return view(db,date);}
module.exports={view,sync};