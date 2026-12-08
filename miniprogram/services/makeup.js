const S=require('./store'),Cat=require('../core/catalog');
const C=require('../core/continuity'),{epoch,reduceEvent}=require('../core/reduceEvent');
function queue(db,date){
 const session=(db.makeupSessions||[]).find(s=>s.date===date);
 const done=new Set(session?.answers.map(a=>a.entry_id)||[]);
 return {session,tasks:(session?.ids||[]).filter(id=>!done.has(id)).map(id=>({w:Cat.words.find(w=>w.id===id),kind:'makeup',new:(session.newIds||[]).includes(id),practiceId:session.id})).filter(t=>t.w)};
}
function start(db,date){
 const view=C.view(db,date);
 if(!view.makeup||!view.completed)throw Error('请先完成今天的学习，再补昨天的任务');
 const current=queue(db,date).session;if(current)return current;
 const missed=view.makeup, historical=S.clone(db),events=Cat.events(db.events);
 historical.events=events.filter(e=>e.date<missed);
 historical.states={};
 for(const e of historical.events){
  if(e.entry_id)historical.states[e.entry_id]=reduceEvent(historical.states[e.entry_id],{...e,day:e.day??epoch(e.date)});
 }
 historical.assessments=(historical.assessments||[]).filter(a=>a.start<missed).map(a=>({...a,completed:a.completed<missed?a.completed:null,answers:a.answers.filter(answer=>answer.date<missed)}));
 historical.dailyPlans=Object.fromEntries(Object.entries(historical.dailyPlans||{}).filter(([day])=>day<=missed));
 const handled=new Set(events.filter(e=>e.date>=missed&&e.date<=date&&['answer','introduced','semester_contact'].includes(e.kind)).map(e=>e.entry_id));
 const tasks=require('./learning').queue(historical,missed,false,{persist:false}).tasks.filter(t=>!handled.has(t.w.id));
 const session={id:S.id(),date,forDay:missed,ids:tasks.map(t=>t.w.id),newIds:tasks.filter(t=>t.new).map(t=>t.w.id),answers:[]};
 db.makeupSessions=[...(db.makeupSessions||[]),session];S.save(db);return session;
}
function record(db,task,confidence,choice,date){
 const latest=S.load(db.profile.id);
 if(!latest||latest.updatedAt!==db.updatedAt)throw Error('档案已更新，请重新进入补学');
 const q=queue(db,date);
 if(q.session?.id!==task.practiceId||!q.tasks.some(t=>t.w.id===task.w.id)||(!task.new&&!['sure','guess','unknown'].includes(confidence)))throw Error('这张补学卡已失效');
 const answer={entry_id:task.w.id,date,confidence,correct:!task.new&&confidence!=='unknown'&&choice===task.w.id};
 const next=S.clone(db);
 next.makeupSessions.find(s=>s.id===q.session.id).answers.push(answer);
 if(task.new){
  const event={id:S.id(),kind:'introduced',entry_id:task.w.id,date,day:epoch(date),source:'makeup'};
  next.events.push(event);
  next.states[task.w.id]=reduceEvent(next.states[task.w.id],event);
 }
 S.save(next);Object.assign(db,next);return answer;
}
function share(studentId,date,event){
 const kind=event?.from==='button'&&event.target?.dataset?.makeupShare;
 if(!['challenge','achievement'].includes(kind))return null;
 const db=S.load(studentId);
 if(!db||S.currentId()!==studentId)return null;
 let continuity=C.view(db,date);
 if(continuity.makeupReady){
  if((db.streakMakeups||[]).filter(x=>x.claimed.slice(0,7)===date.slice(0,7)).length>=3)throw Error('本月已续上3次，下个月可继续使用');
  const next=S.clone(db);
  next.streakMakeups=[...(db.streakMakeups||[]),{day:continuity.makeup,claimed:date}];
  S.save(next);
  continuity=C.view(next,date);
 }else if(!(db.streakMakeups||[]).some(item=>item.claimed===date))return null;
 const days=continuity.streak.current;
 const card=kind==='challenge'
  ?{title:'我已连续学习 '+days+' 天，邀你挑战连续学词汇 7 天',path:'/pages/home/index'}
  :{title:'我的连续学习成就：已连续学习 '+days+' 天',path:'/pages/home/index'};
 return {continuity,card};
}
module.exports={start,queue,record,share};
