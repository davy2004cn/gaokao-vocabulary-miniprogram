function progress(states,words){states=require('./catalog').states(states);words=words.filter(w=>require('./catalog').canonical(w.id)===w.id);const ss=words.map(w=>states[w.id]).filter(Boolean),total=words.length,secured=ss.filter(s=>s.status==='stable'&&s.lastObjective===true).length,touched=ss.filter(s=>s.status!=='unseen').length,station=total?Math.min(12,Math.floor(secured*12/total)):0,next=station===12?total:Math.ceil((station+1)*total/12);return {total,secured,touched,station,ratio:total?secured/total:0,percent:(total?secured/total*100:0).toFixed(1),toNext:Math.max(0,next-secured),next:Math.min(12,station+1),consolidating:touched-secured};}
function route(evidence,level){
 const start=Math.min(12,Math.max(1,Number(level)||1));
 const station=Math.min(12,start+evidence.station),next=Math.min(12,station+1);
 return {...evidence,start,station,next,toNext:station===12?0:Math.max(0,Math.ceil((next-start)*evidence.total/12)-evidence.secured)};
}
module.exports={progress,route};