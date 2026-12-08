function enabled(versions){
 if(!require('../config').internalTools)return false;
 try{return versions.includes(wx.getAccountInfoSync().miniProgram.envVersion);}catch(_){return false;}
}
function developer(){return enabled(['develop']);}
function canReset(){return enabled(['develop','trial']);}
module.exports={developer,canReset};
