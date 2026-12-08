const S=require('./store'),config=require('../config'),codec=require('./archiveCodec');
const MAX_BYTES=32*1024*1024,PART_CHARS=100000,running=new Set();let initializedEnv='';
function bytes(text){let n=0;for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);if(c<128)n++;else if(c<2048)n+=2;else if(c>=0xd800&&c<=0xdbff&&text.charCodeAt(i+1)>=0xdc00&&text.charCodeAt(i+1)<=0xdfff){n+=4;i++;}else n+=3;}return n;}
function split(text){const parts=[];for(let i=0;i<text.length;){let end=Math.min(text.length,i+PART_CHARS);if(end<text.length&&text.charCodeAt(end-1)>=0xd800&&text.charCodeAt(end-1)<=0xdbff)end--;parts.push(text.slice(i,end));i=end;}return parts;}
async function call(action,data={}){
 require("./privacy").ensure();
 if(!config.cloudEnv)throw Error('尚未配置云环境；本机学习和导出仍可正常使用。');
 if(!wx.cloud?.callFunction)throw Error('当前环境不支持云开发，本机记录保留。');
 let response;try{if(initializedEnv!==config.cloudEnv){if(typeof wx.cloud.init==='function')wx.cloud.init({env:config.cloudEnv,traceUser:false});initializedEnv=config.cloudEnv;}response=await wx.cloud.callFunction({name:'vocabularyBackup',data:{action,...data}});}catch(e){console.warn('云备份调用失败',action,e.errMsg||e.message||'unknown');throw Error('云端暂未连接成功，本机记录保留；请稍后重试或继续上传。');}
 if(!response?.result||response.result.error)throw Error(response?.result?.error||'云端未返回有效结果，本机记录保留。');return response.result;
}
function status(studentId=S.currentId()){return {available:!!config.cloudEnv,pending:studentId?S.read('cloudUpload:'+studentId,null):null,receipt:studentId?S.read('cloudReceipt:'+studentId,null):null};}
async function upload(options={}){
 require("./privacy").ensure();
 if(!config.cloudEnv)throw Error('尚未配置云环境；本机学习和导出仍可正常使用。');
 const db=S.load();if(!db)throw Error('请先建立档案');const studentId=db.profile.id;if(running.has(studentId))throw Error('这份档案正在上传，请稍候');running.add(studentId);
 const jobKey='cloudUpload:'+studentId,fs=wx.getFileSystemManager();
 try{
  let job=S.read(jobKey,null),text,previousJob=null;if(options.fresh){previousJob=job;job=null;}
  if(job){try{text=fs.readFileSync(job.path,'utf8');}catch(_){throw Error('待续传的本机副本未能读取，请保留原档案，稍后重试。');}}
  else{const token=S.id();text=codec.stringify(db);if(bytes(text)>MAX_BYTES)throw Error('当前档案超过32MB，请先保留本机导出');const path=wx.env.USER_DATA_PATH+'/cloud-upload-'+token+'.json';fs.writeFileSync(path,text,'utf8');job={token,path,studentId,name:db.profile.name,sourceUpdatedAt:db.updatedAt,sourcePointer:S.read('record:'+studentId,null),createdAt:new Date().toISOString(),next:0};try{S.write(jobKey,job);}catch(e){try{fs.unlinkSync(path);}catch(_){}throw e;}if(previousJob?.path?.startsWith(wx.env.USER_DATA_PATH+'/cloud-upload-'))try{fs.unlinkSync(previousJob.path);}catch(_){}}
  const parts=split(text),size=bytes(text);if(size>MAX_BYTES||codec.parse(text).profile.id!==studentId)throw Error('续传副本与当前档案不一致，原记录保留');
  const begin=await call('snapshotBegin',{token:job.token,studentId,name:job.name,sourceUpdatedAt:job.sourceUpdatedAt,bytes:size,lengths:parts.map(p=>p.length)});job={...job,next:job.id&&job.id!==begin.id?0:job.next,id:begin.id};S.write(jobKey,job);
  if(!begin.complete)for(let i=job.next;i<parts.length;i++){
   if(options.cancelled?.())throw Error('上传已暂停，已传部分保留，下次可继续');
   await call('snapshotPart',{id:job.id,index:i,text:parts[i]});job={...job,next:i+1,total:parts.length};S.write(jobKey,job);options.onProgress?.({done:i+1,total:parts.length,name:job.name});
  }
  if(options.cancelled?.())throw Error('上传已暂停，已传部分保留，下次可继续');
  const committed=await call('snapshotCommit',{id:job.id});if(!committed.complete||committed.bytes!==size)throw Error('云端尚未确认完整备份，请继续上传');
  const receipt={id:job.id,name:job.name,studentId,sourceUpdatedAt:job.sourceUpdatedAt,savedAt:new Date().toISOString(),bytes:size,digest:committed.digest};
  let receiptSaved=false;try{S.write('cloudReceipt:'+studentId,receipt);S.write(jobKey,'');receiptSaved=true;}catch(_){}
  if(receiptSaved)try{fs.unlinkSync(job.path);}catch(_){}
  let changed=true;try{changed=job.sourcePointer?S.read('record:'+studentId,null)!==job.sourcePointer:S.load(studentId)?.updatedAt!==job.sourceUpdatedAt;}catch(_){}
  return {...receipt,changedSinceSnapshot:changed,receiptSaved};
 }finally{running.delete(studentId);}
}
async function list(){const [current,legacy]=await Promise.all([call('snapshotList'),call('list')]);return [...(current.items||[]),...(legacy.items||[]).map(x=>({...x,format:'legacy'}))].sort((a,b)=>String(b.savedAt).localeCompare(String(a.savedAt))).slice(0,30);}
async function restore(id,format='snapshot-1',options={}){
 const currentId=S.currentId(),before=currentId?S.read('record:'+currentId,null):null;let text,origin;
 if(format==='legacy'){const r=await call('get',{id});text=r.payload;origin={snapshotId:id,format};}
 else{const m=await call('snapshotDescribe',{id});if(!Array.isArray(m.lengths)||m.bytes>MAX_BYTES||m.lengths.length>384)throw Error('云端备份信息无效，原档案保留');const parts=[];
  for(let i=0;i<m.lengths.length;i++){if(options.cancelled?.())throw Error('恢复已暂停，当前档案未改动');const p=await call('snapshotRead',{id,index:i});if(p.index!==i||typeof p.text!=='string'||p.text.length!==m.lengths[i])throw Error('云端分片不完整，原档案保留');parts.push(p.text);}
  text=parts.join('');if(bytes(text)!==m.bytes)throw Error('云端备份大小不一致，原档案保留');origin={snapshotId:id,format,name:m.name,sourceUpdatedAt:m.sourceUpdatedAt,savedAt:m.savedAt,digest:m.digest};
 }
 if(options.cancelled?.())throw Error('恢复已暂停，当前档案未改动');
 if(S.currentId()!==currentId||currentId&&S.read('record:'+currentId,null)!==before)throw Error('下载期间本机档案已更新或切换，未改动当前档案；请重新恢复');
 const raw=codec.parse(text);raw.cloudOrigin={...origin,restoredAt:new Date().toISOString()};return S.importCopy(raw,{preservePlacement:true});
}
module.exports={upload,list,restore,status,bytes,split};
