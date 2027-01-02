let selectedDay=reviewDay(),monthView=false,learningMap=new Map(),lastToday=selectedDay;
function updateLearningHome(scores) {
  const today=reviewDay();
  if (selectedDay===lastToday) selectedDay=today;
  lastToday=today;
  const {days,streak}=learningDays(items,scores,today);
  learningMap=days;
  const current=days.get(dayKey(today));
  const words=current?.words||0,quiz=current?.quiz||0;
  const wordTarget=Number(voicePrefs.dailyGoal)||20,quizTarget=Number(voicePrefs.quizGoal)||8;
  $('homeWords').textContent=`${words} / ${wordTarget}`;
  $('homeQuiz').textContent=`${quiz} / ${quizTarget}`;
  $('homeStreak').textContent=`${streak} 天`;
  $('homeDays').textContent=`${learningReport(days,today,true).active} 天`;
  $('checkIn').textContent=words>=wordTarget && quiz>=quizTarget?'今日双目标已完成':current?'今日已打卡':'完成一次复习或答题即可打卡';
  drawLearningCalendar();
}
function drawLearningCalendar() {
  const date=new Date(selectedDay),year=date.getFullYear(),month=date.getMonth();
  const first=new Date(year,month,1),count=new Date(year,month+1,0).getDate();
  $('monthName').textContent=`${year} 年 ${month+1} 月`;
  $('monthAfter').disabled=new Date(year,month+1,1).getTime()>reviewDay();
  const calendar=$('studyCalendar');calendar.replaceChildren();
  for (const day of '一二三四五六日') node(calendar,'small',day);
  for (let i=0;i<count;i++) {
    const stamp=reviewDay(first,i),key=dayKey(stamp),row=learningMap.get(key);
    const button=node(calendar,'button',String(i+1));
    if (!i) button.style.gridColumnStart=String(1+(first.getDay()+6)%7);
    button.disabled=stamp>reviewDay();
    button.classList.toggle('studied',!!row);
    button.setAttribute('aria-pressed',String(stamp===selectedDay));
    button.title=`${key} · 词汇 ${row?.words||0} · 语法 ${row?.quiz||0}`;
    button.setAttribute('aria-label',button.title);
    button.onclick=()=>{selectedDay=stamp;drawLearningCalendar();calendar.querySelector('[aria-pressed=true]').focus();};
  }
  drawLearningReport();
}
function drawLearningReport() {
  const key=dayKey(selectedDay),row=learningMap.get(key);
  $('dateDetail').textContent=`${key} · `+(row?`已打卡 · 词汇 ${row.words} 条 · 语法 ${row.quiz} 题`:'暂无学习记录');
  const report=learningReport(learningMap,selectedDay,monthView);
  $('weekReport').setAttribute('aria-pressed',String(!monthView));
  $('monthReport').setAttribute('aria-pressed',String(monthView));
  $('reportRange').textContent=`${report.first} 至 ${report.last}`;
  $('reportTotals').textContent=`打卡 ${report.active} 天 · 复习 ${report.words} 条次 · 语法 ${report.quiz} 题次\n语法答对 ${report.correct} / ${report.attempts} 次 · 正确率 ${report.accuracy}`;
}
for (const [id,delta] of [['monthBefore',-1],['monthAfter',1]]) $(id).onclick=()=>{
  const d=new Date(selectedDay);
  selectedDay=new Date(d.getFullYear(),d.getMonth()+delta,1).getTime();
  drawLearningCalendar();
};
$('monthToday').onclick=()=>{selectedDay=reviewDay();drawLearningCalendar();};
$('weekReport').onclick=()=>{monthView=false;drawLearningReport();};
$('monthReport').onclick=()=>{monthView=true;drawLearningReport();};
$('goalSettings').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('pages/settings.html#learning')});