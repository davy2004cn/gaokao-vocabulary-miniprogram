const cache=new Map();
function hash(value){let n=2166136261;for(const c of String(value))n=Math.imul(n^c.charCodeAt(0),16777619)>>>0;return n;}
function ranks(items,seed){
 const key=String(seed)+':'+items.length;if(cache.has(key))return cache.get(key);
 let state=hash(seed);const shuffled=items.map(x=>x.id);
 function random(){state+=0x6D2B79F5;let t=state;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;}
 for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}
 const result=new Map(shuffled.map((id,i)=>[id,i]));if(cache.size>=16)cache.delete(cache.keys().next().value);cache.set(key,result);return result;
}
function testBank(items,seed,history){const seen=new Map();for(const a of history||[])seen.set(a.id,(seen.get(a.id)||0)+1);const rank=ranks(items,seed);return items.map(q=>({...q,rotationSeen:seen.get(q.id)||0})).sort((a,b)=>a.rotationSeen-b.rotationSeen||rank.get(a.id)-rank.get(b.id));}
module.exports={ranks,testBank};
