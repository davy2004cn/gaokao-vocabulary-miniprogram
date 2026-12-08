const Nav=require('../../services/navigation');
const store=require('../../services/store'),L=require('../../services/learning');
Page({...require('../../services/shareUi').methods,onShareTimeline(){return require('../../services/shareUi').timeline(this);},onShareAppMessage(event){require('../../services/analytics').track('share_trigger',{channel:'friend'});if(!this.data.shareMakeupKind&&this.data.shareCard)return {title:this.data.shareCard.title,imageUrl:this.data.shareImage||undefined,path:'/pages/home/index'};
 if(this.makeup&&this.data.done){
  try{
   const result=require('../../services/makeup').share(this.studentId,L.today(),event);
   if(result){this.setData({completion:result.continuity,makeupApplied:true});return {...result.card,imageUrl:this.data.shareImage||undefined};}
  }catch(e){this.setData({error:e.message});}
 }
 return {title:'我在挑战连续学英语词汇 7 天，一起来试试？',path:'/pages/home/index?challenge=7'};},touch(){if(this.activeAt)this.activeSeconds=(this.activeSeconds||0)+Math.min(45,(Date.now()-this.activeAt)/1000);this.activeAt=Date.now();if(this.task)this.task.activeSeconds=this.activeSeconds||0;},onHide(){this.touch();this.activeAt=null;},onUnload(){this.activeAt=null;},back(){Nav.back(this,'/pages/home/index');},
 onShow(){wx.showShareMenu?.({menus:['shareAppMessage','shareTimeline']});this.activeAt=Date.now();try{if(this.studentId&&this.studentId!==store.currentId()){Nav.open(this,'/pages/home/index');return;}if(!this.date)return;const latest=store.load(this.studentId);if(L.today()!==this.date||latest?.updatedAt!==this.db?.updatedAt)this.next();}catch(e){this.setData({error:e.message});}},
 data:{card:null,selected:'',revealed:false,help:false,reason:false,feedback:null,done:false,blocked:'',error:'',completed:0,remaining:0},
 onLoad(options){
  if(!require('../../config').accessEnforced){this.startSession(options);return;}
  require('../../services/access').learning().then(()=>this.startSession(options),e=>this.setData({error:e.message||'暂时无法核验使用资格'}));
 },
 startSession(options){require('../../services/analytics').track('study_start',{mode:options?.mode||'daily'});this.studentId=store.currentId();this.returning=options?.returning==='1';this.makeup=options?.mode==='makeup';this.practice=this.makeup||options?.mode==='practice';try{if(this.practice){const db=store.load(this.studentId);if(db){if(this.makeup)require('../../services/makeup').start(db,L.today());else require('../../services/optionalStudy').startPractice(db,L.today());}}this.next();}catch(e){this.setData({error:e.message});}},
 next(){if(require("../../config").accessEnforced&&!this.studentId)return;try{if(this.date&&this.date!==L.today()){this.makeup=false;this.practice=false;this.returning=false;}this.db=store.load(this.studentId);if(!this.db){Nav.open(this,'/pages/profile/index');return;}if(!this.db.assessment){Nav.open(this,'/pages/placement/index',true);return;}if(!this.db.settings.timeConfirmed&&!this.db.profile.preview){Nav.open(this,'/pages/plan/index',true);return;}
 const date=L.today(),q=this.makeup?require('../../services/makeup').queue(this.db,date):this.practice?require('../../services/optionalStudy').practiceQueue(this.db,date):L.queue(this.db,date,this.returning),task=q.tasks[0];this.task=task?{...task,returning:this.returning}:null;let completion=L.continuity.view(this.db,date);if(!this.practice&&!task&&!q.blocked)completion=L.finishDay(this.db,date,this.returning);if(this.practice)completion={...completion,message:'自愿再练的记录已保存；同日重复不增加长期掌握证据。'};const summary=L.summary(this.db,date),memory=task?L.program.hintFor(task.w,{...this.db,wordIndex:Object.fromEntries(L.words.map(w=>[w.id,w]))}):null;
 this.setData({internalFixture:this.db.internalFixture||null,practice:!!this.practice,makeup:!!this.makeup,completion,card:task?require('../../core/teaching').card(task.w,this.db):null,ipaText:task?"/"+task.w.ipa.replace(/^\/+|\/+$/g,"")+"/":"",context:task?.questionType==='context'?require('../../data/contexts')[task.w.id]:null,cardTopic:task?.topic||null,memory:memory,topic:q.topic||null,topicWords:q.topic?L.words.filter(w=>q.topic.ids.includes(w.id)&&this.db.events.some(e=>e.entry_id===w.id&&e.date===date)).map(w=>({id:w.id,word:w.word,meaning:w.meaning})):[],isNew:!!task?.new,baselineCheck:task?.kind==='baseline',kind:task?(task.new?(task.lateNew?'新词 · 考前先认识':'新词'):this.makeup?'补学':this.practice?'自愿再练':task.assessmentId?'阶段检验':task.kind==='baseline'?'基础抽查':task.kind==='return'?'返家验收':'到期复习'):'',why:task?.reason||'',choices:task&&!task.new?L.reviewChoices(task.w,L.words,date):[],selected:'',revealed:false,feedback:null,returning:this.returning,done:!task&&!q.blocked,blocked:q.blocked||'',completed:this.practice?(q.session?.answers.length||0):summary.completed,dayNew:summary.newCount,dayReview:new Set(this.db.events.filter(e=>e.date===date&&e.kind==="answer"&&e.entry_id).map(e=>L.catalog.canonical(e.entry_id))).size,remaining:q.tasks.length,help:false,reason:false,error:''},()=>{if(wx.pageScrollTo)wx.pageScrollTo({scrollTop:0,duration:0});});this.date=date;this.activeSeconds=0;this.activeAt=Date.now();
 if(task&&!this.introShown&&!this.makeup){
  this.introShown=true;
  const fresh=q.tasks.filter(item=>item.new).length;
  wx.showModal?.({title:this.practice?'这一遍再练':'本轮学习安排',content:this.practice?'本轮还有 '+q.tasks.length+' 个词要再练。':'本轮预计还有 '+q.tasks.length+' 个词：新词 '+fresh+' 个，复习 '+(q.tasks.length-fresh)+' 个。',showCancel:false,confirmText:'开始',complete:()=>{if(this.date===date)this.activeAt=Date.now();}});
 }
 if(!task&&!q.blocked&&this.introShown&&!this.finishShown&&!this.makeup){
  this.finishShown=true;require('../../services/analytics').track('study_complete',{mode:this.practice?'practice':'daily',newCount:summary.newCount,reviewCount:this.data.dayReview,streak:completion.streak?.current||0,touched:summary.progress.touched});
  const answers=q.session?.answers||[];
  const right=answers.filter(a=>a.correct&&a.confidence==='sure').length;
  const review=this.data.dayReview;
  const content=this.practice?'本轮已完成。'+' 再练 '+answers.length+' 个词，确定答对 '+right+' 个。':'今天已完成。新学 '+summary.newCount+' 个词，回顾 '+review+' 个词。';
  wx.showModal?.({title:this.practice?'再练小结':'今日学习小结',content,showCancel:false,confirmText:'知道了'});
 }
 }catch(e){this.setData({error:e.message});}},
 choose(e){this.touch();if(this.data.feedback)return;this.setData({selected:e.currentTarget.dataset.id});},

 reveal(){this.touch();this.setData({revealed:true});},help(){try{if(!this.data.help&&this.task)L.noteHint(this.db,this.task.w,this.date);this.setData({help:!this.data.help});}catch(e){this.setData({error:e.message});}},reason(){this.setData({reason:!this.data.reason});},
 seen(){this.touch();if(this.busy||!this.task?.new||!this.data.revealed)return;this.busy=true;try{if(L.today()!==this.date)throw Error('日期已变化，请重新进入今天的学习');if(this.makeup)require('../../services/makeup').record(this.db,this.task,null,null,this.date);else L.record(this.db,this.task,null,null,this.date);this.next();}catch(e){this.setData({error:e.message});}finally{this.busy=false;}},
 submit(e){this.touch();if(this.busy||this.data.feedback||!this.task||this.task.new)return;const confidence=e.currentTarget.dataset.confidence;if(confidence!=='unknown'&&!this.data.selected){wx.showToast({title:'先选一个意思',icon:'none'});return;}
 this.busy=true;try{if(L.today()!==this.date)throw Error('日期已变化，请重新进入今天的学习');const event=this.makeup?require('../../services/makeup').record(this.db,this.task,confidence,this.data.selected,this.date):this.practice?require('../../services/optionalStudy').recordPractice(this.db,this.task,confidence,this.data.selected,this.date):L.record(this.db,this.task,confidence,this.data.selected,this.date);this.setData({completed:this.practice?((this.makeup?this.db.makeupSessions:this.db.practiceSessions)?.find(s=>s.id===this.task.practiceId)?.answers.length||0):this.db.events.filter(e=>e.date===this.date&&['answer','introduced','semester_contact'].includes(e.kind)).length,feedback:{text:this.practice?(event.correct&&confidence==='sure'?'这次认出来了，同日练习不增加间隔成功次数。':(this.makeup?'这次还不熟悉，已记录本次补学。':'这次还不熟悉，已安排后续巩固。')):this.task.questionType==='context'?(event.correct&&confidence==='sure'?'这个句子中的用法已确认，词义记忆会单独复习。':'这个用法还需巩固，之后会再见到。'):event.assisted&&event.correct&&confidence==='sure'?'这次借助提示认出来了，之后再独立回想。':event.correct&&confidence==='sure'?'答对了，之后间隔再复习。':event.correct?'猜对了，仍按不熟悉安排复习。':'近期会再见到它，慢慢记牢。'},revealed:true,help:!event.correct||confidence!=='sure'});if(this.data.help&&!this.makeup)L.noteHint(this.db,this.task.w,this.date);}catch(e){this.setData({error:e.message});}finally{this.busy=false;}},
 again(){Nav.open(this,'/pages/study/index?mode=practice',true);},
 more(){try{const db=store.load(this.studentId);require('../../services/optionalStudy').grant(db,L.today());Nav.open(this,L.queue(db).tasks.length?'/pages/study/index':'/pages/study/index?mode=practice',true);}catch(e){this.setData({error:e.message});}},
 reports(){Nav.open(this,"/pages/report/index");},
 growth(){Nav.open(this,"/pages/growth/index");},
 paper(){Nav.open(this,"/pages/paper/index");},
 home(){Nav.open(this,'/pages/home/index');}
});
