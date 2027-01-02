const dailyAlarm = 'vocabulary-local-day';
async function updateReviewBadge(items,prefs) {
  const count = prefs.reviewBadge ? dailyPlan(items,prefs.dailyGoal).queue.length : 0;
  await chrome.action.setBadgeBackgroundColor({color:'#2563eb'});
  await chrome.action.setBadgeText({text:count ? String(count) : ''});
  await chrome.action.setTitle({title:count ? `随手译 · 今日还需复习 ${count} 条` : '随手译'});
}
async function refreshReviewBadge() {
  const prefs = await chrome.storage.local.get(bookDefaults);
  if (prefs.reviewBadge) await chrome.alarms.create(dailyAlarm,{when:reviewDay(Date.now(),1)+1000});
  else await chrome.alarms.clear(dailyAlarm);
  await bookLock(async()=>updateReviewBadge(await bookStore('get','items')||[],await chrome.storage.local.get(bookDefaults)));
}
chrome.runtime.onInstalled.addListener(refreshReviewBadge);
chrome.runtime.onStartup.addListener(refreshReviewBadge);
chrome.alarms.onAlarm.addListener(alarm=>{if(alarm.name===dailyAlarm) return refreshReviewBadge();});
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area==='local' && (changes.dailyGoal || changes.reviewBadge)) return refreshReviewBadge();
});