const FORMAT='vocab-archive-1';
// Dictionary cells use 0 for an absent property; actual null is a regular value.
function encode(db){
 if(!Array.isArray(db.events)||db.events.length<500)return db;
 const keys=[...new Set(db.events.flatMap(e=>Object.keys(e)))],values=[],lookup=new Map();
 if(keys.length>128||keys.some(k=>['__proto__','prototype','constructor'].includes(k)))return db;
 const rows=db.events.map(e=>{const row=keys.map(k=>{if(e[k]===undefined)return 0;const key=JSON.stringify(e[k]);if(!lookup.has(key)){values.push(e[k]);lookup.set(key,values.length);}return lookup.get(key);});while(row.length&&row[row.length-1]===0)row.pop();return row;});
 const data={...db};delete data.events;return {format:FORMAT,data,eventTable:{keys,values,rows}};
}
function decode(raw){
 if(raw?.format!==FORMAT)return raw;
 const t=raw.eventTable;
 if(!raw.data||typeof raw.data!=='object'||!t||!Array.isArray(t.keys)||!Array.isArray(t.values)||!Array.isArray(t.rows)||t.keys.length>128||new Set(t.keys).size!==t.keys.length||t.keys.some(k=>typeof k!=='string'||['__proto__','prototype','constructor'].includes(k)))throw Error('档案结构不完整，原记录保留');
 const events=t.rows.map(row=>{if(!Array.isArray(row)||row.length>t.keys.length)throw Error('档案记录不完整，原记录保留');const e={};row.forEach((v,i)=>{if(!Number.isInteger(v)||v<0||v>t.values.length)throw Error('档案内容不完整，原记录保留');if(v){const value=t.values[v-1];e[t.keys[i]]=value&&typeof value==='object'?JSON.parse(JSON.stringify(value)):value;}});return e;});
 return {...raw.data,events};
}
function stringify(db){return JSON.stringify(encode(db));}
function parse(text){return decode(JSON.parse(text));}
module.exports={encode,decode,stringify,parse,FORMAT};
