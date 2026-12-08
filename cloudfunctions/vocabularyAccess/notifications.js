const crypto=require('crypto');
const {confirm}=require('./settlement');
const {applyFullRefund}=require('./refunds');

// The adapter must authenticate the WeChat push before invoking either handler.
async function deliver(cloud,appid,event){
 const {OpenId:owner,OutTradeNo:orderId,GoodsInfo:goods}=event;
 if(typeof owner!=='string'||!owner||!(/^[a-f0-9]{32}$/).test(orderId||'')||goods?.Quantity!==1)throw Error('发货通知参数无效');
 const db=cloud.database(),{data:[order]}=await db.collection('vocabulary_payment_orders')
  .where({_id:orderId,owner}).limit(1).get();
 if(!order||order.productId!==goods.ProductId)throw Error('发货道具或订单不一致');
 if(order.state==='refunded')return;
 const accountId=crypto.createHash('sha256').update(owner).digest('hex');
 const result=await confirm(cloud,owner,appid,accountId,orderId);
 if(!result.confirmed&&!result.refunded)throw Error('发货订单尚未确认');
}
async function refund(cloud,event,verifiedRefund){
 if(event.RetCode!==0)return;
 return applyFullRefund(cloud.database(),verifiedRefund);
}
module.exports={deliver,refund};
