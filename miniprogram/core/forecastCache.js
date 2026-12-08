function basis(db,date){return JSON.stringify([require('./dynamicPlan').version,require('./personalGoal').version,require('./startFit').version,date,db.profile?.id,db.profile?.exam,db.settings,db.trialLevel,db.assessment,db.events,db.states,db.cycles,db.extraStudy,db.practiceSessions]);}
function stamp(db,date){let h=2166136261;for(const ch of basis(db,date))h=Math.imul(h^ch.charCodeAt(0),16777619)>>>0;return 'forecast-cache-1:'+h;}
function valid(db,date){return !!db.forecastDetails?.basis&&db.forecastDetails.basis===stamp(db,date);}
module.exports={stamp,valid};
