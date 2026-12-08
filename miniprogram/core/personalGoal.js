const version='personal-goal-v1';
const scope=require('./catalog').standard2025.scopeById;
// 切换目标保留既有拓展词复习，只改变尚未学习词的范围。
function pool(words,goal='cet6',states={}){
 return goal==='core'?words.filter(w=>scope[w.id]!=='x'||states[w.id]&&(states[w.id].status!=='unseen'||states[w.id].paperPending)):words;
}
module.exports={version,pool};
