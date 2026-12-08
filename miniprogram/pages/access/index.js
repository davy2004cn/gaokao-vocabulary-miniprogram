const access=require('../../services/access');
const inviteDeadline=1794686459402;
function statusError(result){
 if(result.error==='wechat_identity')return '微信身份未识别，请退出小程序后重新扫码。';
 if(result.error==='access_collection_missing')return '云端资格记录尚未初始化，可先输入 PDF 体验码。';
 if(result.error==='access_database')return '云端资格记录暂不可用，请稍后重试。';
 return '';
}
Page({
 data:{showPreview:Date.now()<inviteDeadline,busy:false,status:null,error:''},
 async previewPurchase(){
  if(!this.data.showPreview||this.data.busy)return;
  this.setData({busy:true,error:''});
  try{
   let code='';
   if(!this.data.status?.previewEnabled){
    const input=await new Promise((resolve,reject)=>wx.showModal({title:'输入 PDF 体验码',editable:true,placeholderText:'粘贴体验码',success:resolve,fail:reject}));
    if(!input.confirm)return;
    code=input.content||'';
   }
   const result=await access.check('previewPurchase',{code});
   const reason=statusError(result);
   if(reason){this.setData({error:reason});return;}
   if(result.denied){this.setData({error:'体验码无效、已用或已过期。'});return;}
   this.showStatus(await access.check());
   wx.showToast({title:'体验资格已开通'});
  }catch(_){this.setData({error:'体验资格暂未开通，请重试。'});}
  finally{this.setData({busy:false});}
 },
 showStatus(status){
  const reason=statusError(status);
  const showPreview=status.previewEnabled===true||status.previewCodeEnabled===true||Boolean(reason)&&Date.now()<inviteDeadline;
  if(reason)this.setData({error:reason});
  this.setData({status,showPreview,previewActive:status.previewUntil>Date.now()});
 },
 onShow(){this.refresh();},
 async refresh(){
  if(this.data.busy)return;
  this.setData({busy:true,error:''});
  try{
   this.showStatus(await access.check());
  }catch(error){
   const detail=String(error.errMsg||error.message||'');
   const code=detail.match(/(?:errCode|code)\s*[:=]\s*(-?\d+)/i)?.[1];
   this.setData({error:'暂时无法连接云端资格服务。'+(code?' 错误码 '+code+'。':'')});
  }
  finally{this.setData({busy:false});}
 }
});
