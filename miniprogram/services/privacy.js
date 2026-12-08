const KEY='vocab-privacy-20261126';
function accepted(){try{return wx.getStorageSync(KEY)?.version===1;}catch(_){return false;}}
function ensure(){if(!accepted())throw Error('请先阅读并确认隐私说明');}
function accept(){wx.setStorageSync(KEY,{version:1,at:new Date().toISOString(),guardianConfirmed:true});}
function initCloud(app){const c=require('../config');let target=app;if(!target&&typeof getApp==='function')target=getApp();let ready=false;if(c.cloudEnv&&wx.cloud){try{wx.cloud.init({env:c.cloudEnv,traceUser:false});ready=true;}catch(_){}}if(target){target.globalData=target.globalData||{};target.globalData.cloudReady=ready;}return ready;}
function install(){if(wx.onNeedPrivacyAuthorization)wx.onNeedPrivacyAuthorization(resolve=>{const pages=getCurrentPages(),gate=pages[pages.length-1]?.selectComponent?.('#privacyGate');if(gate)gate.requestPlatform(resolve);else resolve({event:'disagree'});});}
function authorize(){try{ensure();}catch(e){return Promise.reject(e);}return new Promise((resolve,reject)=>{if(!wx.requirePrivacyAuthorize)return reject(Error('请更新微信后使用此功能'));wx.requirePrivacyAuthorize({success:resolve,fail:()=>reject(Error('未获得隐私授权，本次操作未执行'))});});}
function contract(){if(wx.openPrivacyContract)wx.openPrivacyContract({fail:()=>wx.showToast({title:'后台隐私指引暂未生效，请稍后重试',icon:'none'})});else wx.showToast({title:'请更新微信后查看平台指引',icon:'none'});}
function cloudConsent(){try{ensure();}catch(e){return Promise.reject(e);}return new Promise((resolve,reject)=>wx.showModal({title:'保存云端副本',content:'将上传当前档案的称呼、年级、高考日期、测试答案和学习记录至腾讯云，并使用微信身份标识区分用户。未满14周岁请由监护人确认。',confirmText:'同意上传',success:r=>r.confirm?resolve():reject(Error('已取消，学习记录仍保存在本机')),fail:()=>reject(Error('确认未完成，未开始上传'))}));}
module.exports={accepted,ensure,accept,initCloud,install,authorize,contract,cloudConsent};
