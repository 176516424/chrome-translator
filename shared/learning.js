// Local calendar dates, not fixed 24-hour increments, so DST does not shift days.
function learningDays(entries,scores,now=Date.now()) {
  const days=new Map(),today=dayKey(now);
  function ensure(key) {
    if (!days.has(key)) days.set(key,{words:0,quiz:0,attempts:0,correct:0});
    return days.get(key);
  }
  for (const entry of entries) {
    for (const key of historyDays(entry)) if (key<=today) ensure(key).words++;
  }
  if (scores.history) {
    for (const [day,row] of Object.entries(scores.history)) {
      const key=day.split('-').map(v=>v.padStart(2,'0')).join('-');
      if (key>today || !row.ids.length) continue;
      Object.assign(ensure(key),{quiz:new Set(row.ids).size,attempts:row.attempts,correct:row.correct});
    }
  } else {
    for (const question of quizBank) {
      const day=scores[question.id]?.day;
      if (!day) continue;
      const key=day.split('-').map(v=>v.padStart(2,'0')).join('-');
      if (key<=today) ensure(key).quiz++;
    }
  }
  let streak=0;
  const start=days.has(today)?0:-1;
  while (days.has(dayKey(reviewDay(now,start-streak)))) streak++;
  return {days,streak};
}
function learningReport(days,anchor,monthly) {
  const d=new Date(anchor),y=d.getFullYear(),m=d.getMonth();
  const first=monthly?new Date(y,m,1).getTime():reviewDay(anchor,-((d.getDay()+6)%7));
  const count=monthly?new Date(y,m+1,0).getDate():7;
  const totals={words:0,quiz:0,attempts:0,correct:0,active:0};
  for (let i=0;i<count;i++) {
    const day=days.get(dayKey(reviewDay(first,i)));
    if (!day) continue;
    totals.active++;
    for (const key of ['words','quiz','attempts','correct']) totals[key]+=day[key];
  }
  return {...totals,first:dayKey(first),last:dayKey(reviewDay(first,count-1)),
    accuracy:totals.attempts?Math.round(totals.correct*100/totals.attempts)+'%':'—'};
}