// 主窗口和小组件共用。旧备份里的其他记录原样保留，不进入追番视图和排期。
function isAnimeRecord(t){
  if(t?.kind!=='media') return false;
  const m=t.media;
  if(!m?.type) return m?.unit!=='卷'&&m?.unit!=='章';
  return ['动画','番剧','动漫','anime'].includes(m.type);
}

function onAnimeSchedule(t){
  return isAnimeRecord(t)&&!t.hideInWidget&&(!t.media?.status||t.media.status==='watching');
}

function countAiredEpisodes(t, tzConvert){
  var m=t.media||{};
  var start=/^(\d{4})-(\d{2})-(\d{2})$/.exec(m.startDate||'');
  if(!start) return 0;
  var d0=Date.UTC(+start[1],+start[2]-1,+start[3]);
  var now=new Date(), clock=now;
  var time=/^(\d{1,2}):(\d{2})$/.exec(t.time||'');
  if(!time || +time[1]>23 || +time[2]>59) return 0;
  var jst=tzConvert!==false;
  if(jst) clock=new Date(now.getTime()+9*60*60000);
  var day=jst?Date.UTC(clock.getUTCFullYear(),clock.getUTCMonth(),clock.getUTCDate())
    :Date.UTC(clock.getFullYear(),clock.getMonth(),clock.getDate());
  var minutes=jst?clock.getUTCHours()*60+clock.getUTCMinutes():clock.getHours()*60+clock.getMinutes();
  // 来源的 24:00 是排期日的次日零点。
  if(m.airDayOffset===1) day-=86400000;
  if(minutes < (+time[1])*60+(+time[2])) day-=86400000;
  var days=Math.floor((day-d0)/86400000);
  if(days<0) return 0;
  var step=Math.max(1,m.weeks||1)*7;
  var n=Math.floor(days/step)+1;
  if(m.pauseFrom&&m.pauseTo){
    var p0=Date.parse(m.pauseFrom+'T00:00:00Z'), p1=Date.parse(m.pauseTo+'T00:00:00Z');
    var a=Math.max(d0,p0), b=Math.min(day,p1);
    // 按停更区间内的实际排期数扣除，包含起止日。
    if(b>=a) n-=Math.max(0,Math.floor((b-d0)/86400000/step)-Math.ceil((a-d0)/86400000/step)+1);
  }
  n=Math.max(0,n);
  if(m.total>0&&n>m.total) n=m.total;
  return n;
}

function isPausedAirDate(t,ds){
  var m=t.kind==='media'&&t.media;
  return !!(m&&m.pauseFrom&&m.pauseTo&&ds>=m.pauseFrom&&ds<=m.pauseTo);
}
