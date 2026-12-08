const version='start-fit-9-curriculum-new-before-low-frequency';
const standard2025=require('./catalog').standard2025;
function unseen(state){return !state||state.status==='unseen'&&!state.paperPending;}
function coreCoverageRemaining(words,states={},level=null){return words.filter(w=>{const s=states[w.id];if(standard2025.scopeById[w.id]==='x'||w.startingKnown)return false;if(level!==null&&w.level<level)return false;return !s||s.status==='unseen'||s.paperPending;}).length;}
// 专题只在同一难度内改变顺序，不能跨过起点的难度优先级。
function fresh(words,states,level,topicIds=[],coverageWords=words){
 const candidates=words.filter(w=>unseen(states[w.id])&&!w.startingKnown),atOrAbove=candidates.filter(w=>w.level>=level);
 const core=atOrAbove.filter(w=>standard2025.scopeById[w.id]!=='x'),extension=atOrAbove.filter(w=>standard2025.scopeById[w.id]==='x');
 const compare=(a,b)=>Math.abs(a-level)-Math.abs(b-level)||a-b;
 if(core.length)return ranked(core,compare,topicIds);
 if(coreCoverageRemaining(coverageWords,states,level))return [];
 return ranked(extension,compare,topicIds);
}
function baseline(words,states,level,topicIds=[]){
 const candidates=words.filter(w=>w.level<level&&!w.startingKnown&&unseen(states[w.id])),core=candidates.filter(w=>standard2025.scopeById[w.id]!=='x'),extension=candidates.filter(w=>standard2025.scopeById[w.id]==='x'),compare=(a,b)=>b-a;
 if(core.length)return ranked(core,compare,topicIds);
 if(coreCoverageRemaining(words,states))return [];
 return ranked(extension,compare,topicIds);
}
function ranked(words,compare,topicIds){
 const buckets=new Map(),topic=new Set(topicIds);
 for(const w of words){if(!buckets.has(w.level))buckets.set(w.level,[[],[],[]]);buckets.get(w.level)[w.startingKnown?2:topic.has(w.id)?0:1].push(w);}
 return [...buckets.keys()].sort(compare).flatMap(level=>buckets.get(level).flat());
}
function topicCandidate(word,state,level,dateDay,coreOnly=false){
 if(state&&!state.paperPending&&state.due!=null&&state.due<=dateDay)return true;
 const isCore=standard2025.scopeById[word.id]!=='x';
 return !word.startingKnown&&(!coreOnly||isCore)&&unseen(state)&&word.level>=Math.max(1,level-2)&&word.level<=Math.min(12,level+1);
}
module.exports={version,unseen,fresh,baseline,topicCandidate,coreCoverageRemaining};
