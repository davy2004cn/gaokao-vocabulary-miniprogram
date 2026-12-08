const S=require('./store'),L=require('./learning'),{epoch,iso}=require('../core/reduceEvent');
function returning(){
 let env='release';try{env=wx.getAccountInfoSync().miniProgram.envVersion;}catch(_){}
 if(env!=='develop')throw Error('该入口仅供开发工具内部验收');
 const previous=S.currentId(),date=L.today();
 try{
  const db=S.create('内部样本 · 返家验收','内部模拟',iso(epoch(date)+365),true,8);
  db.internalFixture={kind:'boarding-return',created:date,notice:'内部合成材料安排，未发生真实纸面学习；作答仅供流程验收。'};S.save(db);
  L.paper(db,5,iso(epoch(date)-5));return db;
 }catch(e){if(previous)S.select(previous);throw e;}
}
async function cloudLarge(options={}){
 if(!require('./environment').developer())throw Error('仅供开发工具验收');
 const previous=S.currentId(),date=L.today(),ids=[];let result;
 try{const db=S.create('内部样本 · 大档案云验收','内部模拟',iso(epoch(date)+365),true,8);ids.push(db.profile.id);db.internalFixture={kind:'cloud-large',notice:'容量合成记录，不代表真实学习'};
 db.events=Array.from({length:65700},(_,i)=>({id:'cloud-large-'+i,entry_id:L.words[i%L.words.length].id,kind:'answer',date:iso(epoch(date)-2190+Math.floor(i/30)),day:epoch(date)-2190+Math.floor(i/30),correct:true,confidence:'sure',choice_id:L.words[i%L.words.length].id,source:'scheduled_review',rule_version:'v4',question_type:'recognition',budgetSeconds:15,activeSeconds:12,timingVersion:'dynamic-time-v4.2-5'}));S.save(db);
 const B=require('./cloudBackup');let pause=false;try{await B.upload({cancelled:()=>pause||options.cancelled?.(),onProgress:p=>{options.onProgress?.('首次上传 '+p.done+'/'+p.total);if(p.done>=2)pause=true;}});}catch(e){if(!/暂停/.test(e.message))throw e;}
 if(options.cancelled?.())throw Error('验收已暂停，样本和续传记录保留');
 const receipt=await B.upload({cancelled:options.cancelled,onProgress:p=>options.onProgress?.('续传 '+p.done+'/'+p.total)});
 options.onProgress?.('下载并核对完整事件');const restored=await B.restore(receipt.id,'snapshot-1',{cancelled:options.cancelled});ids.push(restored.profile.id);
 if(JSON.stringify(restored.events)!==JSON.stringify(db.events))throw Error('恢复内容与原始样本不一致');
 result={date,events:db.events.length,bytes:receipt.bytes,snapshotId:receipt.id,interruptedAfterParts:2,restoredEvents:restored.events.length,status:'PASS',scope:'同一微信开发工具连接真实云端，非跨账号或双手机'};S.write('cloudLargeAcceptance',result);return result;
 }finally{if(previous&&ids.includes(S.currentId()))S.select(previous);}
}
module.exports={returning,cloudLarge};
