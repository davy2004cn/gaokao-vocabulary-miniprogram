const KEY='vocab-usage-consent-v1',QUEUE='vocab-usage-queue-v1';let session='',asked=false,working=false,retryTimer,retryDelay=1000;
function allowed(){try{return wx.getStorageSync(KEY)===true;}catch(_){return false;}}
function accept(){const alreadyAllowed=allowed();wx.setStorageSync(KEY,true);if(!alreadyAllowed)track('open');}
function ask(){if(allowed()){flush();return;}if(asked||!require('./privacy').accepted()||wx.getStorageSync(KEY)===false)return;asked=true;wx.showModal({title:'帮助我们改进学习体验',content:'是否同意记录打开、测试进度、学习天数和分享操作？数据以匿名代号保存至腾讯云，不收集姓名、题目答案或分享对象。未满14周岁请由监护人确认。拒绝不影响学习，可在隐私页关闭。',confirmText:'同意',cancelText:'暂不同意',success:r=>{if(r.confirm)accept();else wx.setStorageSync(KEY,false);}});}
function start(){session=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);track('open');}
function track(type,details={}){try{if(!allowed())return;if(!session)session=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);let profile='';try{profile=require('./store').currentId();}catch(_){}const item={id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),session,type,profile,at:new Date().toISOString(),details};const q=wx.getStorageSync(QUEUE)||[];q.push(item);wx.setStorageSync(QUEUE,q.slice(-100));flush();}catch(_){}}
function scheduleRetry(){
 if(!allowed()||retryTimer)return;
 retryTimer=setTimeout(()=>{retryTimer=undefined;flush();},retryDelay);
 retryDelay=Math.min(retryDelay*2,60000);
}
async function flush(){
 if(working||!allowed()||!wx.cloud)return;
 clearTimeout(retryTimer);
 retryTimer=undefined;
 working=true;
 try{
  while(allowed()){
   const batch=(wx.getStorageSync(QUEUE)||[]).slice(0,20);
   if(!batch.length){retryDelay=1000;return;}
   const {result}=await wx.cloud.callFunction({name:'vocabularyUsage',data:{events:batch}});
   if(!allowed())return;
   if(!result?.ok){scheduleRetry();return;}
   const ids=new Set(batch.map(event=>event.id));
   wx.setStorageSync(QUEUE,(wx.getStorageSync(QUEUE)||[]).filter(event=>!ids.has(event.id)));
  }
 }catch(_){
  scheduleRetry();
 }finally{working=false;}
}
function withdraw(){clearTimeout(retryTimer);retryTimer=undefined;retryDelay=1000;wx.setStorageSync(KEY,false);wx.removeStorageSync(QUEUE);}
module.exports={allowed,accept,ask,start,track,flush,withdraw};
