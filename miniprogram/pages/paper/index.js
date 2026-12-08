const Nav=require('../../services/navigation');
const store=require('../../services/store'),L=require('../../services/learning');
Page({back(){Nav.back(this,'/pages/parent/index');},
 onShow(){try{if(this.studentId&&this.studentId!==store.currentId())Nav.open(this,"/pages/home/index");}catch(e){this.setData({error:e.message});}},
 data:{hasStudent:false,startDate:L.today(),endDate:L.today(),cycle:null,dayIndex:0,dayLabels:[],rows:[],error:'',image:'',pageIndex:0,pageCount:1,pageNumbers:[1],canvasHeight:1697,exporting:false},
 onLoad(){this.studentId=store.currentId();try{this.db=store.load(this.studentId);this.setData({hasStudent:!!this.db,tested:!!this.db?.assessment});if(this.db?.cycles.length)this.showCycle(this.db.cycles[this.db.cycles.length-1]);if(this.db?.assessment&&require('../../services/learning').continuity.view(this.db,L.today()).completed){const {iso,epoch}=require('../../core/reduceEvent'),startDate=iso(epoch(L.today())+1);this.setData({startDate,endDate:this.data.endDate<startDate?startDate:this.data.endDate,editingDates:true,image:''});}}catch(e){this.setData({error:e.message});}},
 toggleWords(){this.setData({wordsOpen:!this.data.wordsOpen});},start(e){const startDate=e.detail.value;this.setData({editingDates:true,image:'',error:'',startDate,endDate:this.data.endDate<startDate?startDate:this.data.endDate});},
 end(e){this.setData({endDate:e.detail.value,editingDates:true,image:'',error:''});},
 generate(){this.runWithAccess(()=>this.generateMaterial());},
 activate(){this.runWithAccess(()=>this.activateMaterial());},
 runWithAccess(run){if(!require('../../config').accessEnforced){run();return;}require('../../services/access').learning().then(run,e=>this.setData({error:e.message||'暂时无法核验使用资格'}));},
 generateMaterial(){try{this.db=store.load(this.studentId);if(!this.db)throw Error('请先建立档案');if(!this.db.assessment)throw Error('请先完成起点测试或进入开发预览');let {startDate,endDate}=this.data;if(startDate===L.today()&&L.continuity.view(this.db,L.today()).completed){const {iso,epoch}=require('../../core/reduceEvent');startDate=iso(epoch(L.today())+1);if(endDate<startDate)endDate=startDate;this.setData({startDate,endDate});}
 const {validDate}=require('../../core/studyCalendar'),{epoch}=require('../../core/reduceEvent');
 if(!validDate(startDate)||!validDate(endDate)||startDate<L.today()||endDate<startDate)throw Error('请选择有效的住校起止日期');
 const cycle=L.paper(this.db,epoch(endDate)-epoch(startDate)+1,startDate,true);this.showCycle(cycle);}catch(e){this.setData({error:e.message});}},
 activateMaterial(){try{if(!this.cycle?.preview)return;const db=store.load(this.studentId);if(!db)throw Error("请先建立档案");this.db=db;this.showCycle(L.paper(db,this.cycle.length,this.cycle.start));}catch(e){this.setData({error:e.message});}},
 showCycle(cycle){this.cycle=cycle;this.setData({cycle,startDate:cycle.start,endDate:cycle.end,editingDates:false,wordsOpen:false,dayLabels:cycle.days.map(d=>d.date),dayIndex:0,pageIndex:0,image:'',error:''});this.showDay();if(this.data.rows.length)this.exportImage();},
 day(e){this.setData({dayIndex:+e.detail.value,pageIndex:0,image:''});this.showDay();if(this.data.rows.length)this.exportImage();},
 showDay(){const d=this.cycle.days[this.data.dayIndex];this.setData({dayBreakdown:{fresh:d.newIds.length,review:d.reviewIds.length,online:d.onlineContacts||0}});const index=new Map(L.words.map(w=>[w.id,w]));this.rows=[...d.newIds,...d.reviewIds].map(id=>({...require('../../core/teaching').card(index.get(L.catalog.canonical(id)),this.db||{states:{},events:[]}),id,ipa:String(index.get(L.catalog.canonical(id))?.ipa||'').replace(/^\/+|\/+$/g,''),kind:d.newIds.includes(id)?'新词':'复习'}));const ctx=wx.createCanvasContext('sheet',this),pages=[[]];let used=0;function lines(text,size){ctx.setFontSize(size);let n=1,line='';for(const ch of String(text)){if(ctx.measureText(line+ch).width>1080){n++;line=ch;}else line+=ch;}return n*(size+7);}
 for(const w of this.rows){const height=lines('□ '+w.kind+'  '+w.word+'  '+w.pos+'  /'+w.ipa+'/',25)+lines(w.meaning,22)+lines(w.en,21)+lines(w.zh,21)+lines(w.hint,19)+15;
 if(pages[pages.length-1].length&&(used+height>1495||pages[pages.length-1].length>=10)){pages.push([]);used=0;}pages[pages.length-1].push(w);used+=height;}
 this.printPages=pages;this.setData({rows:this.rows,pageCount:pages.length,pageNumbers:pages.map((_,i)=>i+1),pageIndex:0,image:''});},
 page(e){this.setData({pageIndex:+e.currentTarget.dataset.index,image:''});this.exportImage();},
 exportImage(){if(this.data.exporting||!this.cycle)return;const requestedDay=this.data.dayIndex,requestedPage=this.data.pageIndex;this.setData({exporting:true,error:'',image:''});const ctx=wx.createCanvasContext('sheet',this),W=1200,H=1697,left=60,width=1080,rows=this.printPages[this.data.pageIndex];let y=155;
 ctx.setFillStyle('#ffffff');ctx.fillRect(0,0,W,H);ctx.setFillStyle('#254332');ctx.setFontSize(34);ctx.fillText(this.cycle.days[this.data.dayIndex].date+' · 每日学习单',left,65);ctx.setFontSize(20);ctx.fillText('每天看词、读例句，自行打钩；返家无需补录。',left,106);
 function text(value,size=21,color='#254332'){ctx.setFontSize(size);ctx.setFillStyle(color);let line='';for(const char of String(value)){if(ctx.measureText(line+char).width>width){ctx.fillText(line,left,y);y+=size+7;line=char;}else line+=char;}if(line){ctx.fillText(line,left,y);y+=size+7;}}
 for(const w of rows){text('□ '+w.kind+'  '+w.word+'  '+w.pos+'  /'+w.ipa+'/',25);text(w.meaning,22);text(w.en,21);text(w.zh,21);text(w.hint,19,'#60705a');y+=15;}
 if(y>H-40){this.setData({exporting:false,error:'本词内容超过单页图片容量，请先按页面材料学习。原材料保留，未截断。'});return;}
 ctx.setFontSize(18);ctx.setFillStyle('#7a8773');ctx.fillText('单词背记宝 · 第 '+(this.data.pageIndex+1)+' / '+this.data.pageCount+' 页',left,H-35);
 ctx.draw(false,()=>wx.canvasToTempFilePath({canvasId:'sheet',width:W,height:H,destWidth:W,destHeight:H,fileType:'png',success:res=>{if(this.data.dayIndex!==requestedDay||this.data.pageIndex!==requestedPage){this.setData({exporting:false});return;}this.setData({image:res.tempFilePath,exporting:false});},fail:e=>this.setData({exporting:false,error:e.errMsg||'图片生成未完成'})},this));},
 imageError(){this.setData({error:'打印图片未能显示，请重新生成；学习材料和进度已保留。',image:''});},
 async saveImage(){try{await require('../../services/privacy').authorize();}catch(e){this.setData({error:e.message});return;}this.saveImageAuthorized();},saveImageAuthorized(){if(!this.data.image)return;wx.saveImageToPhotosAlbum({filePath:this.data.image,success:()=>{if(this.cycle?.preview){try{this.activateMaterial();}catch(e){this.setData({error:e.message});}}wx.showToast({title:'已保存学习单'});},fail:()=>this.setData({error:'未保存到相册，可先预览图片，再使用微信提供的保存或分享操作。'})});},
 test(){Nav.open(this,"/pages/placement/index");},
 profiles(){Nav.open(this,"/pages/profile/index");},
 parent(){Nav.open(this,"/pages/parent/index",true);},
 home(){Nav.open(this,'/pages/home/index');}
});
