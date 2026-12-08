const crypto=require('node:crypto');
const {deliver}=require('./notifications');
const appid='wx36842ffd54c8a1cb';
function signatureMatches(signature,parts){
 if(typeof signature!=='string'||!/^[a-f0-9]{40}$/.test(signature)||parts.some(p=>typeof p!=='string'||!p))return false;
 const digest=crypto.createHash('sha1').update(parts.sort().join('')).digest();
 return crypto.timingSafeEqual(digest,Buffer.from(signature,'hex'));
}
function decrypt(encoded,keyString){
 const key=Buffer.from(keyString+'=','base64');
 const decipher=crypto.createDecipheriv('aes-256-cbc',key,key.subarray(0,16));
 decipher.setAutoPadding(false);
 const plain=Buffer.concat([decipher.update(Buffer.from(encoded,'base64')),decipher.final()]);
 const pad=plain.at(-1);
 if(pad<1||pad>32||plain.length<20+pad||!plain.subarray(-pad).every(b=>b===pad))throw Error('消息填充无效');
 const end=20+plain.readUInt32BE(16);
 if(end>plain.length-pad||plain.subarray(end,-pad).toString()!==appid)throw Error('消息 AppID 无效');
 return JSON.parse(plain.subarray(20,end).toString());
}
function response(statusCode,body){
 return {statusCode,headers:{'Content-Type':'text/plain; charset=utf-8'},body};
}
async function handle(cloud,request,env=process.env){
 const {WX_PUSH_TOKEN:token,WX_PUSH_AES_KEY:key}=env;
 if(!token||!/^[A-Za-z0-9+/]{43}$/.test(key||''))return response(503,'not configured');
 const query=request.queryStringParameters||{};
 const {timestamp,nonce}=query;
 if(request.httpMethod==='GET'){
  return typeof query.echostr==='string'&&signatureMatches(query.signature,[token,timestamp,nonce])
   ?response(200,query.echostr):response(403,'invalid signature');
 }
 if(request.httpMethod!=='POST')return response(405,'method not allowed');
 try{
  const raw=request.isBase64Encoded?Buffer.from(request.body,'base64').toString():request.body;
  const {Encrypt}=JSON.parse(raw);
  if(!signatureMatches(query.msg_signature,[token,timestamp,nonce,Encrypt]))return response(403,'invalid signature');
  const event=decrypt(Encrypt,key);
  if(event.Event==='xpay_goods_deliver_notify')await deliver(cloud,appid,event);
  else if(/^xpay_/.test(event.Event||''))return response(503,'event not connected');
  return response(200,'success');
 }catch(_){return response(500,'callback processing failed');}
}
module.exports={handle};
