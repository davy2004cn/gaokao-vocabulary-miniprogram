const PREFIX='vocab-wx-v1',codec=require('./archiveCodec');
const clone=x=>JSON.parse(JSON.stringify(x));
function read(key,fallback){try{const value=wx.getStorageSync(PREFIX+':'+key);return value===undefined||value===''?fallback:value;}catch(e){throw Error('本机存储暂时无法读取，请稍后重试；原记录未清除。');}}
function write(key,value){wx.setStorageSync(PREFIX+':'+key,value);}
function id(){return Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);}
function profiles(){return read('profiles',[]);}
function currentId(){return read('current','');}
function select(studentId){if(!profiles().some(p=>p.id===studentId))throw Error('学生档案不存在');write('current',studentId);}
function load(studentId=currentId()){
 if(!studentId)return null;
 const pointer=read('record:'+studentId,null);
 if(!pointer)return null;
 try{const text=wx.getFileSystemManager().readFileSync(pointer,'utf8'),raw=codec.parse(text);if(raw.rule_version!=='v4'){const backup=wx.env.USER_DATA_PATH+'/before-v4-'+studentId+'.json';try{wx.getFileSystemManager().readFileSync(backup,'utf8');}catch(_){wx.getFileSystemManager().writeFileSync(backup,text,'utf8');}raw.migrationBackup=backup;}if(raw.catalogVersion!=='catalog-1'){const backup=wx.env.USER_DATA_PATH+'/before-catalog1-'+studentId+'.json';try{wx.getFileSystemManager().readFileSync(backup,'utf8');}catch(_){wx.getFileSystemManager().writeFileSync(backup,text,'utf8');}raw.catalogVersion='catalog-1';raw.catalogNotice='学习目标规范为5840单元，原5842个主词条及历史ID保留；重复内容不再双算，未删除学习记录。';}return require('../core/program').migrate(raw);}catch(e){throw Error('本机档案暂时无法读取，请先保留数据并从备份恢复。');}
}
function save(db){
 if(!db?.profile?.id)throw Error('档案缺少标识');
 const studentId=db.profile.id,fs=wx.getFileSystemManager(),old=read('record:'+studentId,null),prior=read('backups:'+studentId,[]),originalList=clone(profiles());
 const candidate=clone(db);require('../core/program').migrate(candidate);candidate.catalogVersion='catalog-1';candidate.version=require('../config').version;candidate.updatedAt=new Date().toISOString();
 const text=codec.stringify(candidate),file=wx.env.USER_DATA_PATH+'/vocab-'+id()+'.json';
 const backups=old?[{path:old,at:(()=>{try{const snapshot=JSON.parse(fs.readFileSync(old,'utf8'));return (snapshot.format===codec.FORMAT?snapshot.data:snapshot).updatedAt||'旧版本';}catch(_){return '旧版本';}})()},...prior.filter(x=>x.path!==old)].slice(0,3):prior;
 const list=clone(originalList),index=list.findIndex(p=>p.id===studentId),summary={id:studentId,name:candidate.profile.name,grade:candidate.profile.grade,preview:!!candidate.profile.preview};
 if(index>=0)list[index]=summary;else list.push(summary);
 try{
  fs.writeFileSync(file,text,'utf8');
  if(old)write('backups:'+studentId,backups);
  write('profiles',list);
  // The current record pointer is the final commit; previous files stay intact until it succeeds.
  write('record:'+studentId,file);
 }catch(e){
  let committed=false,pointerKnown=false;try{committed=read('record:'+studentId,null)===file;pointerKnown=true;}catch(_){}
  if(!committed){try{write('profiles',originalList);}catch(_){}try{if(old)write('backups:'+studentId,prior);}catch(_){}if(pointerKnown)try{fs.unlinkSync(file);}catch(_){}throw Error('保存未完成，原数据文件保留。请重试；勿清理本机数据。');}
 }
 Object.assign(db,candidate);
 try{require('./rankSync').schedule();}catch(_){}
 for(const item of prior)if(!backups.some(x=>x.path===item.path)&&item.path!==old&&item.path.startsWith(wx.env.USER_DATA_PATH+'/vocab-'))try{fs.unlinkSync(item.path);}catch(_){}
}
function create(name,grade,exam,preview=false,level=8){
 if(!String(name).trim()||!/^\d{4}-\d{2}-\d{2}$/.test(exam))throw Error('请填写称呼和预计高考日期');
 const stamp=Date.parse(exam+'T00:00:00Z');if(!Number.isFinite(stamp)||new Date(stamp).toISOString().slice(0,10)!==exam)throw Error('预计高考日期不正确');
 if(preview&&(!Number.isInteger(level)||level<1||level>12))throw Error('预览级别须为L1至L12');
 const profile={id:id(),name:String(name).trim().slice(0,30),grade,exam,preview};
 const db={profile,states:{},events:[],cycles:[],assessment:preview?{suggested_level:level,weak_entry_ids:[],provisional:true,source:'开发预览，非测试结果'}:null,placementAnswers:[],settings:{minutes:10,timeConfirmed:!!preview,plannerVersion:require('../core/dynamicPlan').version,futureSchool:0,futureHome:2,error:5},cloudRevision:0,onboarding:preview?{confirmed:true,source:'preview'}:{confirmed:false,phase:'test'}};
 save(db);select(profile.id);return db;
}
function exportFile(db){const file=wx.env.USER_DATA_PATH+'/词汇学习档案-'+db.profile.id+'.json';wx.getFileSystemManager().writeFileSync(file,codec.stringify(db),'utf8');return file;}
function validateImported(raw){
 raw=codec.decode(raw);
 if(!raw||typeof raw!=='object'||!raw.states||!Array.isArray(raw.events)||!Array.isArray(raw.cycles))throw Error('这不是可读取的学习档案');
 // Validate a detached copy: migration and restore must never rewrite the supplied backup.
 raw=clone(raw);
 const validDate=require('../core/studyCalendar').validDate;
 for(const e of raw.events)if(e&&e.date!==undefined&&!validDate(e.date))throw Error('备份中的学习日期无效，原档案保留');
 for(const date of Object.keys(raw.completionDays||{}))if(!validDate(date))throw Error('备份中的完成日期无效，原档案保留');
 if(raw.profile?.exam&&!require('../core/studyCalendar').validDate(raw.profile.exam))throw Error('备份中的高考日期无效，原档案保留');
 const {words}=require('../data/words'),ids=new Set(words.map(w=>w.id));
 const states=Object.create(null);
 for(const [key,s]of Object.entries(raw.states)){if(!ids.has(key))continue;if(!s||!['unseen','learning','consolidating','stable'].includes(s.status)||!Number.isFinite(s.step??0)||s.due!==null&&s.due!==undefined&&!Number.isFinite(s.due))throw Error('词条状态格式不正确');states[key]={...s};}
 const events=raw.events.filter(e=>e&&ids.has(e.entry_id)&&['introduced','answer','paper_planned','semester_contact','hint_view'].includes(e.kind)&&/^\d{4}-\d{2}-\d{2}$/.test(e.date)).map(e=>({...e}));
 for(const e of events)for(const key of ['activeSeconds','budgetSeconds'])if(e[key]!==undefined&&(!Number.isFinite(e[key])||e[key]<0||e[key]>300))throw Error('学习用时记录不正确');
 const cycles=raw.cycles.map(c=>{if(!c||!Array.isArray(c.days)||!Array.isArray(c.ids)||!/^\d{4}-\d{2}-\d{2}$/.test(c.start)||!/^\d{4}-\d{2}-\d{2}$/.test(c.end)||(!Number.isInteger(c.length)||c.length<1||c.length>30))throw Error('打印周期格式不正确');if(c.ids.some(x=>!ids.has(x))||c.days.some(d=>!d||!Array.isArray(d.newIds)||!Array.isArray(d.reviewIds)||[...d.newIds,...d.reviewIds].some(x=>!ids.has(x))))throw Error('打印周期含未知单词');const {epoch,iso}=require('../core/reduceEvent');if(c.days.length!==c.length||iso(epoch(c.start))!==c.start||iso(epoch(c.end))!==c.end||epoch(c.end)-epoch(c.start)!==c.length-1)throw Error('打印周期日期或天数不一致');const all=new Set();c.days.forEach((d,i)=>{if(d.date!==iso(epoch(c.start)+i))throw Error('每日材料日期不连续');const dayIds=[...d.newIds,...d.reviewIds];if(new Set(dayIds).size!==dayIds.length)throw Error('每日材料含重复单词');dayIds.forEach(id=>all.add(id));});if(new Set(c.ids).size!==c.ids.length||all.size!==c.ids.length||c.ids.some(id=>!all.has(id)))throw Error('打印周期清单与每日材料不一致');return c;});
 require('./optionalStudy').validateImport(raw,ids);
 return {...raw,states,events,cycles};
}
function importCopy(raw,options={}){
 const db=validateImported(raw),profile=(db.profile&&typeof db.profile==='object'?db.profile:null)||{name:'导入的学生',grade:'未设置',exam:db.forecastInput?.exam||new Date().getFullYear()+3+'-06-07'};
 db.profile={...profile,id:id(),name:(profile.name||'导入的学生').slice(0,25)+'（导入）',exam:profile.exam||new Date().getFullYear()+3+'-06-07',preview:false};
 db.assessment=db.assessment||(db.events.length?{suggested_level:db.trialLevel||db.events.filter(e=>e.kind==='introduced'&&e.level_at_answer).slice(-1)[0]?.level_at_answer||1,weak_entry_ids:[],provisional:true,source:'沿用导入档案的试学线索，非新测评'}:null);db.settings=db.settings||{cap:10,newcap:5,futureSchool:0,futureHome:2,error:5};db.placementAnswers=options.preservePlacement&&Array.isArray(db.placementAnswers)?db.placementAnswers:[];db.cloudRevision=0;
 save(db);select(db.profile.id);return db;
}
function backups(studentId=currentId()){return read('backups:'+studentId,[]).map((x,i)=>({...x,index:i,label:x.at}));}
function restoreBackup(studentId,index){const list=backups(studentId),item=list[index];if(!item)throw Error('备份不存在');let raw;try{raw=codec.parse(wx.getFileSystemManager().readFileSync(item.path,'utf8'));}catch(e){throw Error('这份备份无法读取，当前档案未改动。');}if(raw.profile?.id!==studentId)throw Error('备份与学生不匹配');return importCopy(raw,{preservePlacement:true});}
function resetLocalTest(){
 if(!require('./environment').canReset())throw Error('此操作仅限测试版本');
 const keys=wx.getStorageInfoSync().keys.filter(key=>key.startsWith(PREFIX+':'));
 const fs=wx.getFileSystemManager(),root=wx.env.USER_DATA_PATH;
 const files=fs.readdirSync(root).filter(name=>/^(?:vocab-|before-v4-|before-catalog1-|cloud-upload-)[a-z0-9-]+\.json$/i.test(name));
 for(const key of keys)wx.removeStorageSync(key);
 for(const name of files)fs.unlinkSync(root+'/'+name);
}
module.exports={resetLocalTest,backups,restoreBackup,read,write,id,profiles,currentId,select,load,save,create,exportFile,validateImported,importCopy,clone};
