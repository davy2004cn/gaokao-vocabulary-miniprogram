const config=require('../config');
async function check(action='status',details={}){
 require("./privacy").ensure();
 if(!wx.cloud?.callFunction||!config.cloudEnv)throw Error('暂时无法核验使用资格，请稍后重试');
 const {result}=await wx.cloud.callFunction({name:'vocabularyAccess',data:{...details,action},config:{env:config.cloudEnv}});
 if(!result)throw Error('使用资格暂未确认，请稍后重试');
 return result;
}
async function learning(){
 const result=await check('start');
 if(!result.allowed)throw Error('一个月试用已到期，请购买长期使用资格后继续学习。');
}
module.exports={check,learning};
