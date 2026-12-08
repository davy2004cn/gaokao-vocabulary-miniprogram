const Nav=require('../services/navigation');
const filename='单词背记宝-整库词汇表.pdf';
Page({
 data:{busy:false,error:'',locked:false,ready:false},
 onShow(){if(!this.data.busy)this.prepare();},
 async prepare(){
  if(this.data.busy)return;
  this.filePath=null;
  this.setData({busy:true,ready:false,error:'',locked:false});
  try{
   const result=await require('../services/access').check('pdf',{format:'base64'});
   if(result.denied){this.setData({locked:true,error:'学习功能免费开放。整库 PDF 目前仅向有下载资格的账号开放。'});return;}
   if(result.error==='pdf_missing'){this.setData({error:'整库 PDF 尚未部署，请更新后再试。'});return;}
   let filePath;
   if(result.base64){
    filePath=wx.env.USER_DATA_PATH+'/vocabulary-full.pdf';
    await new Promise((resolve,reject)=>wx.getFileSystemManager().writeFile({filePath,data:result.base64,encoding:'base64',success:resolve,fail:reject}));
   }else if(result.url){
    const downloaded=await new Promise((resolve,reject)=>wx.downloadFile({url:result.url,success:resolve,fail:reject}));
    if(downloaded.statusCode!==200||!downloaded.tempFilePath)throw Error('下载失败');
    filePath=downloaded.tempFilePath;
   }else throw Error('文件未返回');
   this.filePath=filePath;
   this.setData({ready:true});
  }catch(_){this.setData({error:'暂未取得整库 PDF，请重新读取。'});}
  finally{this.setData({busy:false});}
 },
 open(){this.openDocument();},
 openDocument(sendError=''){
  if(!this.filePath)return;
  this.setData({busy:true,error:sendError});
  wx.openDocument({
   filePath:this.filePath,fileType:'pdf',showMenu:true,
   fail:e=>this.setData({error:'微信未能打开 PDF。'+(e.errMsg?' '+e.errMsg:'')}),
   complete:()=>this.setData({busy:false})
  });
 },
 share(){
  if(this.data.busy||!this.filePath)return;
  const guidance='请在打开的 PDF 右上角选择发送给朋友。';
  if(typeof wx.shareFileMessage!=='function'){this.openDocument(guidance);return;}
  this.setData({busy:true,error:''});
  let fallback=false;
  wx.shareFileMessage({
   filePath:this.filePath,fileName:filename,
   fail:e=>{
    const reason=e.errMsg||'';
    if(/cancel/i.test(reason))return;
    fallback=true;
    this.openDocument(guidance+(reason?' 微信提示 '+reason:''));
   },
   complete:()=>{if(!fallback)this.setData({busy:false});}
  });
 },
 access(){Nav.open(this,'/pages/access/index');},
 back(){Nav.back(this,'/pages/profile/index');}
});
