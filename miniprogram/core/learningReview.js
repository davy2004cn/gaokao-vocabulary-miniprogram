const {epoch,iso}=require('./reduceEvent'),D=require('./dynamicPlan'),Cat=require('./catalog');
const weekdays=['周日','周一','周二','周三','周四','周五','周六'];
function schedule(settings){const s=D.normalize(settings),rows=weekdays.map((label,day)=>({day,label,minutes:Number(s.byWeekday[day]??s.minutes)}));return {rows:[...rows.slice(1),rows[0]],custom:Object.keys(s.byWeekday).length>0,weeklyMinutes:rows.reduce((n,r)=>n+r.minutes,0)};}
function period(db,date,days){
 const end=epoch(date),start=end-days+1,events=db.events.filter(e=>e.date<=date).slice().sort((a,b)=>a.date.localeCompare(b.date)),inWindow=e=>epoch(e.date)>=start&&epoch(e.date)<=end;
 const real=events.filter(e=>['introduced','answer'].includes(e.kind)&&inWindow(e));
 const last=new Map(),cross=[];
 for(const e of events){const previous=last.get(e.entry_id),gap=previous?epoch(e.date)-epoch(previous):null;
  if(e.kind==='answer'&&e.question_type!=='context'&&!e.assisted&&e.correct!==undefined&&gap>=1&&inWindow(e))cross.push(e);
  if(['introduced','answer','hint_view'].includes(e.kind))last.set(e.entry_id,e.date);
 }
 const practice=D.practiceEvents(db).filter(inWindow),contacts=events.filter(e=>['introduced','answer','semester_contact'].includes(e.kind)&&inWindow(e)),timed=[...contacts,...practice].filter(e=>String(e.timingVersion||'').startsWith('dynamic-time-v4.2-')&&Number.isFinite(e.activeSeconds)&&e.activeSeconds>=2&&e.activeSeconds<=300);
 const sure=cross.filter(e=>e.correct&&e.confidence==='sure').length,daysSeen=new Set(real.map(e=>e.date));
 let plannedOnline=0,paperDays=0;const first=events.find(e=>['introduced','answer','paper_planned'].includes(e.kind))?.date;
 for(let day=Math.max(start,first?epoch(first):end+1);day<=end;day++){const d=iso(day);if(db.cycles.some(c=>c.start<=d&&c.end>=d)){paperDays++;continue;}if(Number(db.settings.byWeekday?.[new Date(d+'T00:00:00Z').getUTCDay()]??db.settings.minutes)>0)plannedOnline++;}
 return {days,start:iso(start),end:date,studyDays:daysSeen.size,completedDays:Object.entries(db.completionDays||{}).filter(([d,v])=>inWindow({date:d})&&!v.needsContinuation&&daysSeen.has(d)).length,distinctWords:new Set(real.map(e=>e.entry_id).filter(Boolean)).size,newWords:new Set(real.filter(e=>e.kind==='introduced').map(e=>e.entry_id)).size,contacts:real.length,crossDayAnswers:cross.length,crossDaySure:sure,rate:cross.length>=10?Math.round(sure/cross.length*100):null,guess:cross.filter(e=>e.correct&&e.confidence==='guess').length,notKnown:cross.filter(e=>!e.correct||e.confidence==='unknown').length,assisted:real.filter(e=>e.kind==='answer'&&e.assisted).length,delayed30:cross.filter(e=>e.delayed30Evidence).length,practice:practice.length,measuredMinutes:Math.round(timed.reduce((n,e)=>n+e.activeSeconds,0)/6)/10,timedCards:timed.length,totalCards:contacts.length+practice.length,plannedOnline,paperDays};
}
function review(raw,words,date){
 const db=Cat.view(raw),week=period(db,date,7),month=period(db,date,28),previous=period(db,iso(epoch(date)-7),7),all=[...db.events,...D.practiceEvents(db)].filter(e=>e.date<=date),pool=require('./personalGoal').pool(words,db.settings.goal,db.states),dp=D.plan({words:pool,states:db.states,events:all,date,exam:db.profile.exam,level:db.trialLevel||db.assessment?.suggested_level||1,settings:db.settings});
 const pending=Object.values(db.states).filter(s=>s.paperPending).length,boarding=db.cycles.find(c=>c.start<=date&&c.end>=date);
 let code='collect',title='先积累跨日回忆记录',text='保持已经确认的节奏。新词之后隔天再认，才能判断是否记住。';
 if(boarding){code='paper';title='正在住校材料周期';text='每天按材料学习，返家再验收；纸面勾选不用补录，未验收不算记牢。';}
 else if(pending){code='return';title='先验收这一段的纸面学习';text='还有'+pending+'个词待验收，分配到已确认的时间里，不用一次补完。';}
 else if(week.crossDayAnswers>=10&&week.rate<65){code='consolidate';title='先把最近的词记牢';text='近期跨日确定答对'+week.rate+'%，新词安排会随表现调整；先保持可承受时间，处理不熟悉的词。';}
 else if(dp.windowLimited){code='short';title='临近高考，先抓核心缺口';text='部分新词已缺少完整巩固窗口，可以先认识；选核心目标可优先集中范围，不能承诺全部记牢。';}
 else if(dp.overBudget){code='gap';title='目标与当前投入还有差距';text='先查看按确认时间的长期估算，再决定增加时间或调整阶段目标；程序不会自行加量。';}
 else if(week.crossDayAnswers>=10){code='steady';title='按当前节奏继续积累';text='近期有'+week.crossDayAnswers+'次跨日词义作答，确定答对'+week.rate+'%。继续拉开间隔，观察更长时间后是否还认识。';}
 return {version:'learning-review-1',week,month,previousWeek:previous,change:{studyDays:week.studyDays-previous.studyDays,newWords:week.newWords-previous.newWords},schedule:schedule(db.settings),decision:{code,title,text},timeBasis:dp.estimated?'部分用时仍采用估计':'各类任务已有用时样本',costs:Object.entries(dp.costs).map(([key,seconds])=>({key,label:({new:'新词',review:'词义复习',baseline:'基础抽查',context:'语境检验',return:'返家验收',practice:'同日再练'})[key],seconds:Math.round(seconds),samples:dp.samples[key],estimated:dp.samples[key]<5})),target:{goal:db.settings.goal==='core'?'高考核心':'六级进阶',total:pool.length,touched:pool.filter(w=>db.states[w.id]&&db.states[w.id].status!=='unseen').length,stable:pool.filter(w=>db.states[w.id]?.status==='stable'&&db.states[w.id]?.lastObjective===true).length},notice:'跨日表现只统计间隔至少一天、未先看提示的词义题；猜对不算确定掌握。用时是有效交互记录，不含全部离线或纸面时间。'};
}
function trialCsv(raw,date){
 const db=Cat.view(raw),end=epoch(date);
 const rows=[['日期','计划方式','线上学习卡片数','当天不同词数','新词数','跨日确定答对','跨日作答','有效交互分钟','计时卡片数','纸面用时（手填）','使用观察（手填）']];
 for(let day=end-13;day<=end;day++){
  const d=iso(day),r=period(db,d,1),paper=db.cycles.some(c=>c.start<=d&&c.end>=d);
  rows.push([d,paper?'住校材料':r.plannedOnline?'线上':'',r.contacts,r.distinctWords,r.newWords,r.crossDaySure,r.crossDayAnswers,r.timedCards?r.measuredMinutes:'',r.timedCards,'','']);
 }
 return rows.map(row=>row.join(',')).join('\r\n');
}
module.exports={schedule,period,review,trialCsv};
