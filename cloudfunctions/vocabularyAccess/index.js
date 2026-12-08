const crypto=require('crypto'),cloud=require('wx-server-sdk');
const fs=require('node:fs'),pdfPath=require('node:path').join(__dirname,'vocabulary.pdf');
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV});
const previewInvite={hash:'f07242c341dbab0e5bdd3d2bbff7813275a72c2271e71f3a4f1e672b077c62f8',expiresAt:1794686459402};
exports.main=async (event={})=>{

 const {action='status'}=event;
 if(action==='preparePurchase')return {error:'purchase_closed'};
 if(action==='start')return {allowed:true,purchaseEnabled:false};
 const {OPENID,APPID}=cloud.getWXContext();if(!OPENID)return {error:'wechat_identity'};
 const id=crypto.createHash('sha256').update(OPENID).digest('hex');
 const db=cloud.database(),collectionName='vocabulary_access',col=db.collection(collectionName);
 async function find(){return (await col.where({_id:id}).limit(1).get()).data[0];}
 const pdfPreviewAvailable=fs.existsSync(pdfPath);
 const inviteAvailable=pdfPreviewAvailable&&previewInvite.expiresAt>Date.now();
 const inviteMatches=action==='previewPurchase'&&inviteAvailable&&typeof event.code==='string'&&/^[a-f0-9]{18}$/i.test(event.code.trim())&&crypto.createHash('sha256').update(event.code.trim().toUpperCase()).digest('hex')===previewInvite.hash;
 const previewEnabled=process.env.VOCABULARY_PREVIEW_ENABLED==='true'&&pdfPreviewAvailable&&process.env.VOCABULARY_PREVIEW_TESTER===id;
 let account;
 try{account=await find();}
 catch(error){
  const missing=error.errCode===-502005||/collection (not exists|does not exist)/i.test(error.errMsg||error.message||'');
  if(missing&&inviteMatches){
   try{await db.createCollection(collectionName);}catch(createError){
    if(!/already exists|already exist/i.test(createError.errMsg||createError.message||''))return {error:'access_database'};
   }
   try{account=await find();}catch(_){return {error:'access_database'};}
  }else return {error:missing?'access_collection_missing':'access_database'};
 }
 if(!account&&action==='previewPurchase'&&(previewEnabled||inviteMatches)){
  try{await col.add({data:{_id:id}});}catch(e){if(!await find())throw e;}
  account=await find();
 }
 if(action==='previewPurchase'){
  if(!(previewEnabled||inviteMatches)||!account)return {denied:true};
  let until=Date.now()+24*3600000;
  if(inviteMatches){
   const key='pdf-preview-'+previewInvite.hash;
   try{await col.add({data:{_id:key,claimedBy:id,previewUntil:until}});}
   catch(error){
    const {data:[claim]}=await col.where({_id:key}).limit(1).get();
    if(!claim)throw error;
    if(claim.claimedBy!==id)return {denied:true};
    until=claim.previewUntil;
   }
  }
  await col.doc(id).update({data:{previewUntil:until}});
  return {previewUntil:until};
 }
 if(action==='pendingPurchases'){
  if(!require('./settlement').canConfirm())return {orders:[]};
  const orders=cloud.database().collection('vocabulary_payment_orders');
  const {data}=await orders.where({owner:OPENID,state:'pending'}).orderBy('createdAt','desc').limit(10).get();
  const {data:unreported}=await orders.where({owner:OPENID,state:'fulfilled',deliveryNotifiedAt:cloud.database().command.exists(false)}).orderBy('createdAt','desc').limit(10).get();
  return {orders:[...unreported,...data].map(row=>row._id)};
 }
 if(action==='confirmPurchase')return require('./settlement').confirm(cloud,OPENID,APPID,id,event.outTradeNo);
 const paid=account?.entitlement==='active'&&(account.paidUntil==null||account.paidUntil>Date.now()),expiresAt=account?.expiresAt??null;
 if(action==='pdf'){
  if(!paid&&!(pdfPreviewAvailable&&account?.previewUntil>Date.now()))return {denied:true};
  if(event.format==='base64'){
   if(!fs.existsSync(pdfPath))return {error:'pdf_missing'};
   return {base64:fs.readFileSync(pdfPath).toString('base64')};
  }
  if(!process.env.VOCABULARY_PDF_FILE_ID)return {error:'pdf_missing'};
  const {fileList}=await cloud.getTempFileURL({fileList:[{fileID:process.env.VOCABULARY_PDF_FILE_ID,maxAge:300}]});
  if(!fileList[0]?.tempFileURL)throw Error('PDF暂不可用');
  return {url:fileList[0].tempFileURL};
 }
 if(!['start','status'].includes(action))throw Error('操作无效');
 return {previewEnabled,previewCodeEnabled:inviteAvailable,previewUntil:pdfPreviewAvailable?account?.previewUntil||null:null,recoverEnabled:require('./settlement').canConfirm(),paid,paidUntil:paid?account.paidUntil??null:null,lifetime:paid&&account.paidUntil==null,expiresAt,allowed:true,purchaseEnabled:false};
};
