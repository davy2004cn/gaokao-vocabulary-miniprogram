// Check server-side participation before sending any learning scores.
let timer;
function schedule(){clearTimeout(timer);timer=setTimeout(()=>{sync().catch(()=>{});},1000);}
async function sync(){
 if(!require('./privacy').accepted()||!wx.cloud)return;
 const S=require('./store'),profile=S.currentId();if(!profile)return;
 const db=S.load(profile);if(!db?.assessment||db.profile.preview||db.internalFixture)return;
 const {result}=await wx.cloud.callFunction({name:'vocabularyRank',data:{action:'list',profile}});
 if(!result?.ok||!result.joined)return;
 const latest=S.load(profile);if(!latest?.assessment||latest.profile.preview||latest.internalFixture)return;
 const L=require('./learning');
 await wx.cloud.callFunction({name:'vocabularyRank',data:{action:'sync',profile,stats:{level:L.level(latest),touched:L.summary(latest).progress.touched,streak:L.continuity.view(latest,L.today()).streak.current,alias:require('./publicAlias').display(latest)}}});
}
module.exports={schedule,sync};
