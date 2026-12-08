const crypto=require('crypto'),https=require('https');
const offerId="1450715956";
const products=Object.freeze({annual:{id:"hydyynb",price:9900},lifetime:{id:"hydyzsb",price:16900}});
function getJson(url){
 return new Promise((resolve,reject)=>{
  const req=https.get(url,res=>{
   let body='';res.setEncoding('utf8');res.on('data',chunk=>body+=chunk);
   res.on('end',()=>{try{if(res.statusCode!==200)throw Error();resolve(JSON.parse(body));}catch(_){reject(Error('微信登录校验暂不可用'));}});
  });
  req.setTimeout(5000,()=>req.destroy());
  req.on('error',()=>reject(Error('微信登录校验暂不可用')));
 });
}
const sign=(key,data)=>crypto.createHmac('sha256',key).update(data).digest('hex');
function ready(){
 return process.env.XPAY_ENABLED==='true'&&Boolean(process.env.XPAY_APP_KEY&&process.env.WECHAT_APP_SECRET&&process.env.VOCABULARY_PDF_FILE_ID);
}
async function prepare(cloud,owner,appid,event){
 const {XPAY_APP_KEY,WECHAT_APP_SECRET}=process.env;
 if(!ready())throw Error('购买暂未开放');
 const plan=event.plan,product=Object.hasOwn(products,plan)?products[plan]:null;
 const goodsPrice=product?.price,productId=product?.id;
 if(!goodsPrice||!productId||!appid||!XPAY_APP_KEY||!WECHAT_APP_SECRET||typeof event.code!=='string')throw Error('购买配置未就绪');
 const url=new URL('https://api.weixin.qq.com/sns/jscode2session');
 url.search=new URLSearchParams({appid,secret:WECHAT_APP_SECRET,js_code:event.code,grant_type:'authorization_code'});
 const auth=await getJson(url);
 if(auth.openid!==owner||!auth.session_key)throw Error('微信身份校验未通过');
 const outTradeNo=crypto.randomBytes(16).toString('hex');
 const signData=JSON.stringify({offerId,buyQuantity:1,env:0,currencyType:'CNY',productId,goodsPrice,outTradeNo});
 await cloud.database().collection('vocabulary_payment_orders').add({data:{_id:outTradeNo,owner,plan,productId,goodsPrice,createdAt:Date.now(),state:'pending'}});
 return {outTradeNo,payment:{mode:'short_series_goods',signData,paySig:sign(XPAY_APP_KEY,'requestVirtualPayment&'+signData),signature:sign(auth.session_key,signData)}};
}
module.exports={prepare,ready};
