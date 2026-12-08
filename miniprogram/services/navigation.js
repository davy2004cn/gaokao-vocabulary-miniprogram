const tabs=new Set(['/pages/home/index','/pages/profile/index','/pages/ranks/index']);
function singlePage(){try{return Number((wx.getEnterOptionsSync?.()||wx.getLaunchOptionsSync?.()||{}).scene)===1154;}catch(_){return false;}}
function guide(){wx.showModal({title:'进入完整小程序',content:'当前是朋友圈预览。请使用页面上的“前往小程序”，进入后即可测试、学习和查看排行榜。',showCancel:false,confirmText:'知道了'});}
function open(page,url,replace=false){
 if(singlePage()){page.setData({error:''});guide();return;}
 const method=tabs.has(url.split('?')[0])?'switchTab':replace?'redirectTo':'navigateTo';
 try{wx[method]({url,fail:()=>page.setData({error:'页面暂时未能打开，请再试一次。'})});}catch(_){page.setData({error:'页面暂时未能打开，请再试一次。'});}
}
function back(page,fallback='/pages/home/index'){
 if(typeof getCurrentPages==='function'&&getCurrentPages().length>1){try{wx.navigateBack({delta:1,fail:()=>open(page,fallback,true)});}catch(_){open(page,fallback,true);}}
 else open(page,fallback,true);
}
module.exports={open,back,singlePage,guide};
