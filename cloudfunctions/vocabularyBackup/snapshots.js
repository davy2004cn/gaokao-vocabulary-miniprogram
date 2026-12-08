const crypto=require('crypto');
const MAX_BYTES=32*1024*1024,PART_CHARS=100000,MAX_PARTS=384,hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const validId=id=>/^[a-f0-9]{64}$/.test(id||'');
const expiryMs=30*86400000, cleanupBatch=8;
function snapshots({db,now=Date.now}){
 const manifests=db.collection('vocabulary_snapshots'),chunks=db.collection('vocabulary_snapshot_parts');
 const stamp=()=>new Date(now()).toISOString();
 function change(id,owner,operation){
  return db.runTransaction(async tx=>{
   const doc=tx.collection('vocabulary_snapshots').doc(id),{data:m}=await doc.get();
   if(!m||m.owner!==owner)throw Error('备份不存在或无权访问');
   return operation(m,doc,tx);
  });
 }
 function requireUpload(m){
  if(m.status==='complete')throw Error('已完成的备份不能改写');
  if(m.status!=='uploading')throw Object.assign(Error('这份上传已过期，请点「另存当前进度」重新备份。'),{code:'UPLOAD_EXPIRED'});
 }
 async function clean(owner,id){
  const state=await change(id,owner,async(m,doc)=>{
   if(m.status==='expired')return {done:true};
   if(m.status==='cleaning')return {offset:m.cleanupOffset,total:m.lengths.length};
   const activity=Date.parse(m.activeAt);
   if(m.status!=='uploading'||!Number.isFinite(activity)||now()-activity<expiryMs)return {protected:true};
   await doc.update({data:{status:'cleaning',cleanupOffset:0}});
   return {offset:0,total:m.lengths.length};
  });
  if(state.done||state.protected)return state;
  const end=Math.min(state.total,state.offset+cleanupBatch);
  await Promise.all(Array.from({length:end-state.offset},(_,i)=>
   chunks.where({_id:id+'-'+(state.offset+i),owner,snapshotId:id}).remove()));
  return change(id,owner,async(m,doc)=>{
   if(m.status==='expired')return {done:true};
   if(m.cleanupOffset!==state.offset)return {done:false};
   const done=end===state.total;
   await doc.update({data:{status:done?'expired':'cleaning',cleanupOffset:end}});
   return {done};
  });
 }
 async function find(col,id){const r=await col.where({_id:id}).limit(1).get();return r.data?.[0]||null;}
 async function owned(owner,id){if(!validId(id))throw Error('备份标识无效');const m=await find(manifests,id);if(!m||m.owner!==owner)throw Error('备份不存在或无权访问');return m;}
 function unpack(raw){if(raw?.format==='vocab-archive-1'){const t=raw.eventTable;if(!raw.data?.profile||!raw.data.states||!Array.isArray(raw.data.cycles)||!Array.isArray(t?.keys)||!Array.isArray(t.values)||!Array.isArray(t.rows))throw Error('备份格式无效');return {profile:raw.data.profile,events:t.rows.length,rule:raw.data.rule_version};}if(!raw?.profile||!raw.states||!Array.isArray(raw.events)||!Array.isArray(raw.cycles))throw Error('备份格式无效');return {profile:raw.profile,events:raw.events.length,rule:raw.rule_version};}
 async function partsFor(m){const parts=[];for(let start=0;start<m.lengths.length;start+=8){const batch=await Promise.all(m.lengths.slice(start,start+8).map(async(length,j)=>{const p=await find(chunks,m._id+'-'+(start+j));if(!p||p.owner!==m.owner||p.text.length!==length||hash(p.text)!==p.digest)throw Error('备份尚未完整，请继续上传');return p.text;}));parts.push(...batch);}return parts;}
 return async(owner,e)=>{
  if(e.action==='snapshotList'){const r=await manifests.where({owner,status:'complete'}).orderBy('savedAt','desc').limit(20).get();return {items:r.data.map(({_id,name,studentId,savedAt,sourceUpdatedAt,bytes,events,digest})=>({_id,name,studentId,savedAt,sourceUpdatedAt,bytes,events,digest,format:'snapshot-1'}))};}
  if(e.action==='snapshotBegin'){
   if(typeof e.token!=='string'||!/^[a-z0-9-]{8,100}$/.test(e.token)||typeof e.studentId!=='string'||!e.studentId||e.studentId.length>100||!Number.isInteger(e.bytes)||e.bytes<2||e.bytes>MAX_BYTES||!Array.isArray(e.lengths)||!e.lengths.length||e.lengths.length>MAX_PARTS||e.lengths.some(n=>!Number.isInteger(n)||n<1||n>PART_CHARS)||e.lengths.reduce((a,b)=>a+b,0)>e.bytes)throw Error('备份参数无效或超过32MB');
   const id=hash(owner+'\n'+e.studentId+'\n'+e.token),existing=await find(manifests,id);
   if(!existing){
    try{
     await manifests.add({data:{_id:id,owner,status:'uploading',bytes:e.bytes,lengths:e.lengths,name:String(e.name||'学生').slice(0,30),studentId:e.studentId,sourceUpdatedAt:String(e.sourceUpdatedAt||'').slice(0,40),createdAt:stamp(),activeAt:stamp()}});
     return {id,complete:false};
    }catch(error){if(!await find(manifests,id))throw error;}
   }
   return change(id,owner,async(m,doc)=>{
    if(m.bytes!==e.bytes||JSON.stringify(m.lengths)!==JSON.stringify(e.lengths))throw Error('续传内容与原备份不一致');
    if(m.status==='complete')return {id,complete:true};
    requireUpload(m);
    await doc.update({data:{activeAt:stamp()}});
    return {id,complete:false};
   });
  }
  const m=await owned(owner,e.id);
  if(e.action==='snapshotCleanExpired')return clean(owner,e.id);
  if(e.action==='snapshotPart'){
   if(!Number.isInteger(e.index)||e.index<0||e.index>=m.lengths.length||typeof e.text!=='string'||e.text.length!==m.lengths[e.index])throw Error('备份分片无效');
   const id=e.id+'-'+e.index,digest=hash(e.text);
   return change(e.id,owner,async(current,doc,tx)=>{
    requireUpload(current);
    const existing=await find(chunks,id);
    if(existing&&(existing.owner!==owner||existing.digest!==digest||existing.text!==e.text))throw Error('备份分片冲突，请保留原副本');
    if(!existing)await tx.collection('vocabulary_snapshot_parts').doc(id).set({data:{owner,snapshotId:e.id,index:e.index,text:e.text,digest}});
    await doc.update({data:{activeAt:stamp()}});
    return {ok:true};
   });
  }
  if(e.action==='snapshotCommit'){
   if(m.status==='complete')return {id:e.id,bytes:m.bytes,digest:m.digest,complete:true};
   requireUpload(m);
   const text=(await partsFor(m)).join('');if(Buffer.byteLength(text,'utf8')!==m.bytes)throw Error('备份大小校验失败，请保留本机导出');
   const record=unpack(JSON.parse(text));if(record.profile.id!==m.studentId)throw Error('备份与学生标识不一致');
   const digest=hash(text);
   return change(e.id,owner,async(current,doc)=>{
    if(current.status==='complete')return {id:e.id,bytes:current.bytes,digest:current.digest,complete:true};
    requireUpload(current);
    await doc.update({data:{status:'complete',digest,events:record.events,ruleVersion:record.rule||'legacy',savedAt:stamp()}});
    return {id:e.id,bytes:m.bytes,digest,complete:true};
   });
  }
  if(m.status!=='complete')throw Error('这份备份尚未上传完成');
  if(e.action==='snapshotDescribe')return {id:e.id,bytes:m.bytes,lengths:m.lengths,digest:m.digest,name:m.name,studentId:m.studentId,savedAt:m.savedAt,sourceUpdatedAt:m.sourceUpdatedAt};
  if(e.action==='snapshotRead'){
   if(!Number.isInteger(e.index)||e.index<0||e.index>=m.lengths.length)throw Error('分片编号无效');const p=await find(chunks,e.id+'-'+e.index);
   if(!p||p.owner!==owner||p.text.length!==m.lengths[e.index]||hash(p.text)!==p.digest)throw Error('备份内容校验失败，当前档案保留');return {text:p.text,index:e.index};
  }
  throw Error('不支持的备份操作');
 };
}
module.exports={snapshots,MAX_BYTES,PART_CHARS};
