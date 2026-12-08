const {epoch,iso}=require('./reduceEvent');
function validDate(date){return typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(epoch(date))&&iso(epoch(date))===date;}
function capacity(settings,from,until){
 if(!validDate(from)||!validDate(until))throw Error('请填写有效的学习日期和高考日期');
 const days=Math.max(0,epoch(until)-epoch(from)),weekly=Array.from({length:7},(_,i)=>Number(settings.byWeekday?.[i]??settings.minutes)),weeks=Math.floor(days/7),start=new Date(from+'T00:00:00Z').getUTCDay();
 let minutes=weeks*weekly.reduce((a,b)=>a+b,0),activeDays=weeks*weekly.filter(n=>n>0).length;
 for(let i=0;i<days%7;i++){const m=weekly[(start+i)%7];minutes+=m;if(m>0)activeDays++;}
 return {days,minutes,activeDays,todayMinutes:weekly[start]};
}
module.exports={capacity,validDate};
