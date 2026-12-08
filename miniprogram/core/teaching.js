const contexts=require('../data/contexts');
const {hintFor}=require('./program');
// 只构造展示内容；答题、义项、调度和掌握状态仍使用原学习单元。
function card(word,db){
 const context=contexts[word.id],memory=hintFor(word,db);
 return {...word,en:context?.en||word.en,zh:context?.zh||word.zh,hint:memory.text,
  teachingVersion:context?.id||'original-v2.4',memoryVersion:memory.id};
}
module.exports={card};
