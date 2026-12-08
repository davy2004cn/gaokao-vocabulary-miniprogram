const crypto=require('crypto');
const {revokeOrder}=require('./entitlements');

// Only an authenticated notification adapter may call this function.
async function applyFullRefund(db,{orderId,refundId,amount},now=Date.now()){
 if(!/^[a-f0-9]{32}$/.test(orderId||'')||typeof refundId!=='string'||!refundId||!Number.isInteger(amount)||amount<=0)throw Error('退款记录无效');
 return db.runTransaction(async tx=>{
  const doc=tx.collection('vocabulary_payment_orders').doc(orderId),{data:order}=await doc.get();
  if(!order?.owner)throw Error('退款对应的订单不存在');
  if(amount!==order.goodsPrice)throw Error('部分退款需要单独处理');
  if(order.state==='refunded'){
   if(order.refundId!==refundId)throw Error('退款记录与已处理结果不一致');
   return {applied:false};
  }
  if(!['pending','fulfilled'].includes(order.state))throw Error('订单状态不允许处理退款');
  if(order.state==='fulfilled'){
   const id=crypto.createHash('sha256').update(order.owner).digest('hex');
   const account=tx.collection('vocabulary_access').doc(id),{data:record}=await account.get();
   if(!record?.purchaseGrants?.some(grant=>grant.orderId===orderId))throw Error('找不到该订单的权益记录');
   const data=revokeOrder(record,orderId,now);
   if(Object.keys(data).length)await account.update({data});
  }
  await doc.update({data:{state:'refunded',refundId,refundedAt:now}});
  return {applied:true};
 });
}
module.exports={applyFullRefund};
