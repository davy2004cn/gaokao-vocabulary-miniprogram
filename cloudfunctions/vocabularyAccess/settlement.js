const https=require('https'),crypto=require('crypto');
function request(url,body){
 return new Promise((resolve,reject)=>{
  const failed=()=>reject(Error('暂时无法向微信确认付款结果'));
  const req=https.request(url,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}:undefined},res=>{
   let raw='';res.setEncoding('utf8');res.on('data',chunk=>raw+=chunk);
   res.on('end',()=>{try{if(res.statusCode!==200)throw Error();resolve(JSON.parse(raw));}catch(_){failed();}});
  });
  req.setTimeout(5000,()=>req.destroy());req.on('error',failed);req.end(body);
 });
}
function canConfirm(){
 return Boolean(process.env.XPAY_APP_KEY&&process.env.WECHAT_APP_SECRET);
}
async function confirm(cloud,owner,appid,accountId,outTradeNo){

 if(typeof outTradeNo!=='string'||!/^[a-f0-9]{32}$/.test(outTradeNo))throw Error('订单号无效');
 const db=cloud.database(),orders='vocabulary_payment_orders',accounts='vocabulary_access';
 const {data:[order]}=await db.collection(orders).where({_id:outTradeNo,owner}).limit(1).get();
 if(!order)throw Error('订单不存在');
 if(order.state==='fulfilled'&&order.deliveryNotifiedAt)return {confirmed:true};
 if(order.state==='refunded')return {confirmed:false,refunded:true};
 if(!canConfirm()||!appid)throw Error('微信查单配置未就绪');
 const tokenUrl=new URL('https://api.weixin.qq.com/cgi-bin/token');
 tokenUrl.search=new URLSearchParams({grant_type:'client_credential',appid,secret:process.env.WECHAT_APP_SECRET});
 const token=await request(tokenUrl);
 if(!token.access_token)throw Error('暂时无法获取微信查单凭证');
 function xpay(route,payload){
 const body=JSON.stringify(payload);
 const paySig=crypto.createHmac('sha256',process.env.XPAY_APP_KEY).update(route+'&'+body).digest('hex');
 const url=new URL('https://api.weixin.qq.com'+route);
 url.search=new URLSearchParams({access_token:token.access_token,pay_sig:paySig});
 return request(url,body);
 }
 const result=await xpay('/xpay/query_order',{openid:owner,env:0,order_id:outTradeNo});
 if(result.errcode!==0||!result.order)throw Error('微信暂未确认订单');
 if(result.order.order_id!==outTradeNo||result.order.paid_fee!==order.goodsPrice)throw Error('微信订单号或实付金额与本地订单不一致');
 // Status 4 may reconcile an existing local grant, but can never create one.
 if(order.state==='fulfilled'&&result.order.status===4){
  await db.collection(orders).doc(outTradeNo).update({data:{deliveryNotifiedAt:Date.now()}});
  return {confirmed:true};
 }
 if(result.order.status!==2)return {confirmed:false};
 const local=await db.runTransaction(async tx=>{
  const doc=tx.collection(orders).doc(outTradeNo),{data:current}=await doc.get();
  if(current.owner!==owner)throw Error('订单不存在');
  if(current.state==='fulfilled')return {confirmed:true};
  if(current.state!=='pending')return {confirmed:false};
  const account=tx.collection(accounts).doc(accountId),{data:record}=await account.get();
  const now=Date.now();
  const data=require('./entitlements').grantOrder(record,{orderId:outTradeNo,plan:current.plan},now);
  if(Object.keys(data).length)await account.update({data});
  await doc.update({data:{state:'fulfilled',fulfilledAt:now}});
  return {confirmed:true};
 });
 if(!local.confirmed)return local;
 const notification=await xpay('/xpay/notify_provide_goods',{env:0,order_id:outTradeNo});
 if(notification.errcode!==0)return {confirmed:false};
 await db.collection(orders).doc(outTradeNo).update({data:{deliveryNotifiedAt:Date.now()}});
 return local;
}
module.exports={confirm,canConfirm};
