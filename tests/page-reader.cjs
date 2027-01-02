// Chrome DOM fixture with fake extension APIs and translation. No network calls.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const {execFileSync}=require('node:child_process');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'sui-page-'));
const chrome=process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const script=pathToFileURL(path.resolve(__dirname,'../extension/content/page-reader.js')).href;
const html=`<!doctype html><meta charset="utf-8">
<nav><p>navigation</p></nav><pre>code</pre><form><p>private</p></form>
<div contenteditable><p>editing</p></div><p style="display:none">hidden</p>
<p id="first" style="display:inline-block">Sample text</p><p>Sample text</p><p>Another paragraph</p><p id="inline">Call <code>getToken()</code> now</p><p id="far" style="margin-top:3000px">Offscreen paragraph</p>
<script>
let handler,calls=0,allowed=false,mode,bar;
const translatedHosts=[];
const attach=Element.prototype.attachShadow;
Element.prototype.attachShadow=function(options){const root=attach.call(this,options);if(this.tagName==='DIV')bar=root;else translatedHosts.push({el:this,root});return root;};
Object.assign(window.chrome||={}, {
  runtime:{id:'test',onMessage:{addListener(fn){handler=fn;}},sendMessage:async msg=>{
    if(msg.type==='selection-config')return {engine:'web',source:'auto',target:'auto',granted:allowed};
    if(msg.type==='selection-web' && msg.page){calls++;return {record:{result:'译文 '+msg.text}};}
  }},storage:{local:{get:async key=>({[key]:mode}),set:async obj=>{mode=Object.values(obj)[0];}},onChanged:{addListener(){}}}
});
</script><script src="${script}"></script><script>
const openReader=()=>new Promise(reply=>handler({type:'page-reader',origin:location.origin},{id:'test'},reply));
const click=label=>[...bar.querySelectorAll('button')].find(b=>b.textContent===label).onclick({isTrusted:true});
const assert=(value,reason)=>{if(!value)throw Error(reason);};
const source=document.getElementById('first');
async function test(){
  assert(!(await openReader()).opened,'permission');
  allowed=true;
  assert((await openReader()).opened && !calls,'manual start');
  await click('发送至 Google 并翻译');
  assert(calls===3 && document.querySelectorAll('span[translate=no]').length===4,'filter/cache/lazy');
  const inlineHost=translatedHosts.find(item=>item.el===document.getElementById('inline').nextElementSibling);
  assert(inlineHost && inlineHost.root.textContent.includes('getToken()') && !inlineHost.root.textContent.includes('[[CODE'),'inline code protection');
  assert(!document.getElementById('far').nextElementSibling?.matches('span[translate=no]'),'offscreen skipped initially');
  document.getElementById('far').scrollIntoView();
  window.dispatchEvent(new Event('scroll'));
  await new Promise(resolve=>setTimeout(resolve,80));
  assert(calls===4 && document.getElementById('far').nextElementSibling?.matches('span[translate=no]'),'offscreen lazy translated');
  const translated=source.nextElementSibling;
  click('原文');assert(translated.style.display==='none','original');
  click('译文');assert(mode==='译文' && source.style.display==='none','translated');
  click('关闭');assert(source.style.display==='inline-block' && !translated.isConnected,'restore');
  window.scrollTo(0,0);
  await openReader();await click('发送至 Google 并翻译');
  assert(calls===4 && source.style.display==='none','saved mode');
  source.textContent='changed';await new Promise(resolve=>setTimeout(resolve,20));
  assert(source.style.display==='inline-block','dynamic page');
  click('关闭');
}
test().then(()=>document.body.dataset.report='pass',e=>document.body.dataset.report=e.message);
</script>`;
try {
  const file=path.join(temp,'test.html');
  fs.writeFileSync(file,html);
  const dom=execFileSync(chrome,['--headless','--no-first-run','--disable-background-networking','--disable-sync','--user-data-dir='+path.join(temp,'profile'),'--virtual-time-budget=2000','--dump-dom',pathToFileURL(file).href],{encoding:'utf8',timeout:25000,stdio:['ignore','pipe','ignore']});
  const report=dom.match(/data-report="([^"]+)"/)?.[1];
  console.log('Chrome page reader:',report);
  if (report!=='pass') process.exitCode=1;
} finally {fs.rmSync(temp,{recursive:true,force:true,maxRetries:8,retryDelay:200});}