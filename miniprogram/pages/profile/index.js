const Nav=require('../../services/navigation');
const store=require('../../services/store');
function defaultExam(gradeIndex=0){const d=new Date(),year=d.getMonth()>=8?d.getFullYear():d.getFullYear()-1;return (year+6-gradeIndex)+'-06-07';}
Page({privacy(){Nav.open(this,"/pages/privacy/index");},back(){Nav.back(this,'/pages/home/index');},
 data:{profiles:[],current:'',name:'',grades:['初一','初二','初三','高一','高二','高三'],gradeIndex:0,exam:defaultExam(),levels:Array.from({length:12},(_,i)=>'L'+(i+1)),previewIndex:7,developer:false,developerOpen:false,backupOpen:false,studentsOpen:false,error:''},
 canReset(){return require('../../services/environment').canReset();},
 resetTest(){if(!this.canReset()||this.cloudBusy)return;wx.showModal({
  title:'清除本机测试记录',
  content:'将清除这台手机上的所有学生测试、学习、住校安排和本机备份。云端副本不受影响。',
  confirmText:'清除重来',
  success:({confirm})=>{if(!confirm||!this.canReset()||this.cloudBusy)return;try{
   store.resetLocalTest();
   wx.switchTab({url:'/pages/home/index'});
  }catch(e){this.setData({error:e.message});}}
 });},
 openAccess(){Nav.open(this,"/pages/access/index");},
 openVocabulary(){Nav.open(this,"/exports/index");},
 refreshBackups(){try{this.setData({backups:store.backups(),error:''});}catch(e){this.setData({error:e.message});}},
 restore(e){try{store.restoreBackup(store.currentId(),+e.currentTarget.dataset.index);this.onShow();wx.showToast({title:'已恢复为新档案',icon:'success'});}catch(e){this.setData({error:e.message});}},
 onHide(){this.cancelCloud=true;},
 pauseCloud(){this.cancelCloud=true;},
 cloudFresh(){return this.cloudUpload({fresh:true});},
 async cloudUpload(options={}){try{await require("../../services/privacy").cloudConsent();}catch(e){this.setData({error:e.message});return;}if(this.cloudBusy)return;this.cloudBusy=true;this.cancelCloud=false;this.setData({error:'',cloudWorking:true,cloudUploading:true,cloudProgress:0,cloudMessage:'正在保存独立云端副本…'});try{const result=await require('../../services/cloudBackup').upload({fresh:options.fresh===true,cancelled:()=>this.cancelCloud,onProgress:p=>this.setData({cloudProgress:Math.floor(p.done/p.total*100)})});this.setData({cloudState:require('../../services/cloudBackup').status(),cloudMessage:result.name+'的副本已保存。'+(result.changedSinceSnapshot?'本机已有更新，可再另存当前进度。':'本机记录未覆盖。')+(result.receiptSaved?'':'本机回执未能保存，下次可继续确认。')});}catch(e){this.setData({error:e.message,cloudMessage:''});try{this.setData({cloudState:require('../../services/cloudBackup').status()});}catch(_){}}finally{this.cloudBusy=false;this.setData({cloudWorking:false,cloudUploading:false});}},
 async cloudList(){if(this.cloudBusy)return;this.cloudBusy=true;this.setData({cloudWorking:true,error:''});try{const cloudItems=await require('../../services/cloudBackup').list();this.setData({cloudItems,cloudMessage:cloudItems.length?'按保存时间排列的独立副本':'还没有完整的云端副本',error:''});}catch(e){this.setData({error:e.message});}finally{this.cloudBusy=false;this.setData({cloudWorking:false});}},
 async cloudRestore(e){if(this.cloudBusy)return;this.cloudBusy=true;this.cancelCloud=false;this.setData({cloudWorking:true,error:''});try{await require('../../services/cloudBackup').restore(e.currentTarget.dataset.id,e.currentTarget.dataset.format||'legacy',{cancelled:()=>this.cancelCloud});this.onShow();this.setData({cloudMessage:'已恢复为独立档案，原档案保留。',error:''});}catch(e){this.setData({error:e.message});}finally{this.cloudBusy=false;this.setData({cloudWorking:false});}},
 async cloudLarge(){if(!require("../../services/environment").developer()||this.cloudBusy)return;this.cloudBusy=true;this.cancelCloud=false;this.setData({cloudMessage:'准备独立容量样本',error:''});try{const r=await require('../../services/devFixtures').cloudLarge({cancelled:()=>this.cancelCloud,onProgress:cloudMessage=>this.setData({cloudMessage})});this.setData({cloudMessage:'真实云端验收通过：'+r.events+'条事件，暂停续传及恢复内容一致。'});}catch(e){this.setData({error:e.message});}finally{this.cloudBusy=false;}},
 returnFixture(){if(!require('../../services/environment').developer())return;try{require('../../services/devFixtures').returning();Nav.open(this,'/pages/home/index');}catch(e){this.setData({error:e.message});}},
 parent(){Nav.open(this,"/pages/parent/index");},
 guide(){Nav.open(this,"/pages/guide/index");},
 onShow(){let recovery={};try{const profiles=store.profiles(),current=store.currentId(),backups=store.backups(current),developer=require('../../services/environment').developer();recovery={profiles,current,canReset:this.canReset(),backups,developer,cloudAvailable:!!require('../../config').cloudEnv,cloudState:require('../../services/cloudBackup').status(current),cloudItems:[]};this.setData(recovery);const db=store.load(current);this.setData({cloudAvailable:!!require('../../config').cloudEnv,profiles,current:store.currentId(),currentProfile:db?.profile||null,tested:!!db?.assessment,backups:store.backups(),developer,developerOpen:developer&&!!this.data.developerOpen,error:''});}catch(e){this.setData({...recovery,currentProfile:null,tested:false,backupOpen:true,studentsOpen:true,error:e.message});}},
 addStudent(){Nav.open(this,'/pages/onboarding/index');},
 start(){Nav.open(this,this.data.currentProfile?'/pages/placement/index':'/pages/onboarding/index');},
 toggleStudents(){this.setData({studentsOpen:!this.data.studentsOpen});},
 toggleBackup(){this.setData({backupOpen:!this.data.backupOpen});},
 toggleDeveloper(){if(require('../../services/environment').developer())this.setData({developerOpen:!this.data.developerOpen});},
 plan(){Nav.open(this,'/pages/plan/index');},
 paper(){Nav.open(this,'/pages/paper/index');},
 name(e){this.setData({name:e.detail.value});},
 grade(e){const gradeIndex=+e.detail.value;this.setData({gradeIndex,exam:defaultExam(gradeIndex)});},
 exam(e){this.setData({exam:e.detail.value});},
 level(e){this.setData({previewIndex:+e.detail.value});},
 async create(){try{require('../../services/privacy').ensure();}catch(e){this.setData({error:e.message});return;}this.createAuthorized();},createAuthorized(){if(this.creating)return;this.creating=true;try{if(this.data.exam<=require('../../services/learning').today())throw Error('请选择今天之后的预计高考日期');store.create(this.data.name,this.data.grades[this.data.gradeIndex],this.data.exam);this.setData({name:'',error:''});Nav.open(this,'/pages/placement/index');}catch(e){this.setData({error:e.message});}finally{this.creating=false;}},
 select(e){if(this.cloudBusy)return;try{store.select(e.currentTarget.dataset.id);Nav.open(this,'/pages/parent/index');}catch(e){this.setData({error:e.message});}},
 preview(){if(!require('../../services/environment').developer())return;try{const level=this.data.previewIndex+1,existing=store.profiles().find(p=>p.preview&&p.name==='开发预览 L'+level);if(existing)store.select(existing.id);else store.create('开发预览 L'+level,'预览',this.data.exam,true,level);Nav.open(this,'/pages/home/index');}catch(e){this.setData({error:e.message});}},
 export(){try{const db=store.load();if(!db)throw Error('请先建立档案');const filePath=store.exportFile(db);if(wx.shareFileMessage)wx.shareFileMessage({filePath,fileName:'词汇学习档案.json',fail:e=>this.setData({error:e.errMsg||'分享未完成，文件仍保留在本机'})});else this.setData({error:'当前微信版本暂不支持文件分享，请更新微信后重试。'});}catch(e){this.setData({error:e.message});}},
 async import(){try{await require('../../services/privacy').authorize();}catch(e){this.setData({error:e.message});return;}this.importAuthorized();},importAuthorized(){if(this.importing)return;if(!wx.chooseMessageFile){this.setData({error:'当前环境不支持选择微信文件，请在手机微信中导入。'});return;}this.importing=true;this.setData({error:''});try{wx.chooseMessageFile({count:1,type:'file',extension:['json'],success:res=>{try{const file=res.tempFiles?.[0];if(!file)throw Error('没有选择可读取的档案');if(file.size>32*1024*1024)throw Error('这份文件超过32MB，请选择单个学生的原始导出档案');const text=wx.getFileSystemManager().readFileSync(file.path,'utf8');store.importCopy(JSON.parse(text));this.onShow();wx.showToast({title:'已另建导入档案',icon:'success'});}catch(e){this.setData({error:e.message});}finally{this.importing=false;}},fail:e=>{this.importing=false;if(!/cancel/i.test(e.errMsg||''))this.setData({error:'文件未能读取，原档案保留，请重新选择。'});}});}catch(e){this.importing=false;this.setData({error:e.message});}}
});
