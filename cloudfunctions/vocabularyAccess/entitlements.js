const YEAR_MS=365*86400000;
function calculate(grants,now,initialExpiry=0){
 let paidUntil=initialExpiry,lifetime=false;
 const valid=grants.filter(grant=>!grant.revokedAt).sort((a,b)=>a.grantedAt-b.grantedAt||a.orderId.localeCompare(b.orderId));
 for(const grant of valid){
  if(grant.plan==='lifetime'){lifetime=true;continue;}
  if(grant.plan==='annual')paidUntil=Math.max(paidUntil,grant.grantedAt)+YEAR_MS;
 }
 return {entitlement:lifetime||paidUntil>now?'active':'inactive',paidUntil:lifetime?null:paidUntil};
}
function grantOrder(account,order,now){
 const grants=account.purchaseGrants||[];
 if(grants.some(item=>item.orderId===order.orderId))return {};
 const legacy=account.purchaseGrants?account.legacyEntitlement:account.entitlement==='active'
  ?{entitlement:'active',paidUntil:account.paidUntil??null}:null;
 const next=[...grants,{orderId:order.orderId,plan:order.plan,grantedAt:now}];
 return snapshot(next,legacy,now);
}
function snapshot(grants,legacy,now){
 const result=calculate(grants,now,legacy?.entitlement==="active"?legacy.paidUntil||0:0);
 if(legacy?.entitlement==='active'){
  if(legacy.paidUntil==null){result.entitlement='active';result.paidUntil=null;}
  else if(result.paidUntil!=null){
   result.paidUntil=Math.max(result.paidUntil,legacy.paidUntil);
   if(result.paidUntil>now)result.entitlement='active';
  }
 }
 return {...result,purchaseGrants:grants,legacyEntitlement:legacy||null};
}
function revokeOrder(account,orderId,now){
 const grants=account.purchaseGrants||[];
 if(!grants.some(item=>item.orderId===orderId&&!item.revokedAt))return {};
 return snapshot(grants.map(item=>item.orderId===orderId?{...item,revokedAt:now}:item),account.legacyEntitlement,now);
}
module.exports={grantOrder,revokeOrder};
