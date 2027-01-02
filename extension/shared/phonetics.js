// Offline IPA reference, phonics rules, conservative syllable splitting and confusable words.
const phoneticLexicon = new Map([
  ['see',['see','siː','siː','看见']],
  ['team',['team','tiːm','tiːm','团队']],
  ['seat',['seat','siːt','siːt','座位']],
  ['tree',['tree','triː','triː','树']],
  ['key',['key','kiː','kiː','密钥；钥匙']],
  ['sheep',['sheep','ʃiːp','ʃiːp','绵羊']],
  ['ship',['ship','ʃɪp','ʃɪp','轮船']],
  ['sit',['sit','sɪt','sɪt','坐']],
  ['skill',['skill','skɪl','skɪl','技能']],
  ['city',['cit·y','ˈsɪt.i','ˈsɪt̬.i','城市']],
  ['bed',['bed','bed','bɛd','床']],
  ['pen',['pen','pen','pɛn','钢笔']],
  ['check',['check','tʃek','tʃɛk','检查']],
  ['web',['web','web','wɛb','网络']],
  ['help',['help','help','hɛlp','帮助']],
  ['yes',['yes','jes','jɛs','是的']],
  ['cat',['cat','kæt','kæt','猫']],
  ['bad',['bad','bæd','bæd','糟糕的']],
  ['map',['map','mæp','mæp','地图']],
  ['plan',['plan','plæn','plæn','计划']],
  ['cap',['cap','kæp','kæp','便帽；上限']],
  ['back',['back','bæk','bæk','返回；背部']],
  ['car',['car','kɑː','kɑːr','汽车']],
  ['start',['start','stɑːt','stɑːrt','开始']],
  ['chart',['chart','tʃɑːt','tʃɑːrt','图表']],
  ['ask',['ask','ɑːsk','æsk','询问']],
  ['fast',['fast','fɑːst','fæst','快速的']],
  ['graph',['graph','ɡrɑːf','ɡræf','图表']],
  ['hot',['hot','hɒt','hɑːt','热的']],
  ['box',['box','bɒks','bɑːks','盒子']],
  ['clock',['clock','klɒk','klɑːk','时钟']],
  ['job',['job','dʒɒb','dʒɑːb','工作']],
  ['dog',['dog','dɒɡ','dɔːɡ','狗']],
  ['song',['song','sɒŋ','sɔːŋ','歌曲']],
  ['port',['port','pɔːt','pɔːrt','端口；港口']],
  ['short',['short','ʃɔːt','ʃɔːrt','短的']],
  ['form',['form','fɔːm','fɔːrm','表格；形式']],
  ['walk',['walk','wɔːk','wɑːk','步行']],
  ['full',['full','fʊl','fʊl','满的']],
  ['book',['book','bʊk','bʊk','书']],
  ['put',['put','pʊt','pʊt','放置']],
  ['fool',['fool','fuːl','fuːl','傻瓜；愚弄']],
  ['food',['food','fuːd','fuːd','食物']],
  ['moon',['moon','muːn','muːn','月亮']],
  ['rule',['rule','ruːl','ruːl','规则']],
  ['zoo',['zoo','zuː','zuː','动物园']],
  ['cup',['cup','kʌp','kʌp','杯子']],
  ['bus',['bus','bʌs','bʌs','公共汽车']],
  ['trust',['trust','trʌst','trʌst','信任']],
  ['work',['work','wɜːk','wɝːk','工作']],
  ['bird',['bird','bɜːd','bɝːd','鸟']],
  ['turn',['turn','tɜːn','tɝːn','转动']],
  ['server',['serv·er','ˈsɜː.və','ˈsɝː.vɚ','服务器']],
  ['about',['a·bout','əˈbaʊt','əˈbaʊt','关于']],
  ['better',['bet·ter','ˈbet.ə','ˈbɛt̬.ɚ','更好的']],
  ['water',['wa·ter','ˈwɔː.tə','ˈwɑː.t̬ɚ','水']],
  ['cake',['cake','keɪk','keɪk','蛋糕']],
  ['name',['name','neɪm','neɪm','名字']],
  ['safe',['safe','seɪf','seɪf','安全的']],
  ['cape',['cape','keɪp','keɪp','披风；海角']],
  ['gate',['gate','ɡeɪt','ɡeɪt','大门；网关']],
  ['rain',['rain','reɪn','reɪn','雨']],
  ['train',['train','treɪn','treɪn','火车；训练']],
  ['day',['day','deɪ','deɪ','一天']],
  ['pay',['pay','peɪ','peɪ','支付']],
  ['change',['change','tʃeɪndʒ','tʃeɪndʒ','改变']],
  ['time',['time','taɪm','taɪm','时间']],
  ['bike',['bike','baɪk','baɪk','自行车']],
  ['drive',['drive','draɪv','draɪv','驾驶；驱动']],
  ['light',['light','laɪt','laɪt','光；轻的']],
  ['right',['right','raɪt','raɪt','正确的；右边']],
  ['white',['white','waɪt','waɪt','白色的']],
  ['knife',['knife','naɪf','naɪf','小刀']],
  ['write',['write','raɪt','raɪt','写']],
  ['climb',['climb','klaɪm','klaɪm','攀登']],
  ['voice',['voice','vɔɪs','vɔɪs','声音']],
  ['join',['join','dʒɔɪn','dʒɔɪn','加入']],
  ['point',['point','pɔɪnt','pɔɪnt','要点；指向']],
  ['home',['home','həʊm','hoʊm','家']],
  ['note',['note','nəʊt','noʊt','笔记；注意']],
  ['code',['code','kəʊd','koʊd','代码']],
  ['phone',['phone','fəʊn','foʊn','电话']],
  ['boat',['boat','bəʊt','boʊt','小船']],
  ['road',['road','rəʊd','roʊd','道路']],
  ['snow',['snow','snəʊ','snoʊ','雪']],
  ['cloud',['cloud','klaʊd','klaʊd','云']],
  ['house',['house','haʊs','haʊs','房子']],
  ['now',['now','naʊ','naʊ','现在']],
  ['clear',['clear','klɪə','klɪr','清晰的']],
  ['near',['near','nɪə','nɪr','靠近']],
  ['here',['here','hɪə','hɪr','这里']],
  ['care',['care','keə','ker','关心']],
  ['share',['share','ʃeə','ʃer','共享']],
  ['pair',['pair','peə','per','一对']],
  ['sure',['sure','ʃʊə','ʃʊr','确定的']],
  ['pure',['pure','pjʊə','pjʊr','纯粹的']],
  ['tour',['tour','tʊə','tʊr','旅行']],
  ['cube',['cube','kjuːb','kjuːb','立方体']],
  ['use',['use','juːz','juːz','使用']],
  ['fan',['fan','fæn','fæn','风扇；迷']],
  ['van',['van','væn','væn','厢式货车']],
  ['thin',['thin','θɪn','θɪn','薄的；瘦的']],
  ['think',['think','θɪŋk','θɪŋk','思考']],
  ['three',['three','θriː','θriː','三']],
  ['sin',['sin','sɪn','sɪn','过失；罪过']],
  ['this',['this','ðɪs','ðɪs','这个']],
  ['they',['they','ðeɪ','ðeɪ','他们']],
  ['ring',['ring','rɪŋ','rɪŋ','铃声；环']],
  ['bridge',['bridge','brɪdʒ','brɪdʒ','桥梁']],
  ['vision',['vi·sion','ˈvɪʒ.ən','ˈvɪʒ.ən','视野；视觉']],
  ['version',['ver·sion','ˈvɜː.ʃən','ˈvɝː.ʒən','版本']],
  ['measure',['mea·sure','ˈmeʒ.ə','ˈmɛʒ.ɚ','测量；措施']],
  ['action',['ac·tion','ˈæk.ʃən','ˈæk.ʃən','行动；操作']],
  ['station',['sta·tion','ˈsteɪ.ʃən','ˈsteɪ.ʃən','站点；车站']],
  ['schedule',['sched·ule','ˈʃed.juːl','ˈskedʒ.uːl','日程；计划表']],
  ['privacy',['pri·va·cy','ˈprɪv.ə.si','ˈpraɪ.və.si','隐私']],
  ['either',['ei·ther','ˈaɪ.ðə','ˈiː.ðɚ','两者之一']],
  ['certificate',['cer·tif·i·cate','səˈtɪf.ɪ.kət','sɚˈtɪf.ɪ.kət','证书']],
  ['network',['net·work','ˈnet.wɜːk','ˈnɛt.wɝːk','网络']],
  ['database',['da·ta·base','ˈdeɪ.tə.beɪs','ˈdeɪ.t̬ə.beɪs','数据库']],
  ['desert',['des·ert','ˈdez.ət','ˈdɛz.ɚt','沙漠（名词）']],
  ['dessert',['des·sert','dɪˈzɜːt','dɪˈzɝːt','甜点']],
  ['quiet',['qui·et','ˈkwaɪ.ət','ˈkwaɪ.ət','安静的']],
  ['quite',['quite','kwaɪt','kwaɪt','相当；十分']],
  ['accept',['ac·cept','əkˈsept','əkˈsɛpt','接受']],
  ['except',['ex·cept','ɪkˈsept','ɪkˈsɛpt','除……之外']],
  ['affect',['af·fect','əˈfekt','əˈfɛkt','影响（常作动词）']],
  ['effect',['ef·fect','ɪˈfekt','ɪˈfɛkt','效果；结果（常作名词）']],
  ['adapt',['a·dapt','əˈdæpt','əˈdæpt','适应；改编']],
  ['adopt',['a·dopt','əˈdɒpt','əˈdɑːpt','采用；收养']],
  ['complement',['com·ple·ment','ˈkɒm.plɪ.ment','ˈkɑːm.plə.mənt','补充；补足物']],
  ['compliment',['com·pli·ment','ˈkɒm.plɪ.mənt','ˈkɑːm.plə.mənt','称赞；恭维']],
  ['principal',['prin·ci·pal','ˈprɪn.sə.pəl','ˈprɪn.sə.pəl','主要的；校长']],
  ['principle',['prin·ci·ple','ˈprɪn.sə.pəl','ˈprɪn.sə.pəl','原则；原理']],
  ['stationary',['sta·tion·ar·y','ˈsteɪ.ʃən.ər.i','ˈsteɪ.ʃə.ner.i','静止的；固定的']],
  ['stationery',['sta·tion·er·y','ˈsteɪ.ʃən.ər.i','ˈsteɪ.ʃə.ner.i','文具；信纸']]
]);

const ipaGroups = [
  {
    name:'单元音',
    items:[
      {ipa:'iː',us:'iː',tag:'长元音 · 前高',tip:'舌尖抵下齿背，舌前部抬高，嘴角自然向两侧舒展，发音长而稳定。',spellings:'ee, ea, e, ey',examples:['see','team','key']},
      {ipa:'ɪ',us:'ɪ',tag:'短元音 · 前次高',tip:'比 /iː/ 舌位略低、口腔更放松，短促有力，不要拖长成 /iː/。',spellings:'i, y',examples:['sit','ship','skill']},
      {ipa:'e',us:'ɛ',tag:'短元音 · 前中',tip:'口型适中微开，舌前部轻抬，介于 /ɪ/ 与 /æ/ 之间。',spellings:'e, ea',examples:['bed','pen','check']},
      {ipa:'æ',us:'æ',tag:'短元音 · 前低',tip:'下颌明显下放，嘴角向两边拉开，舌前部压低，开口比 /e/ 更大。',spellings:'a（闭音节）',examples:['cat','bad','plan']},
      {ipa:'ɑː',us:'ɑː / ɑːr',tag:'长元音 · 后开',tip:'口腔打开，舌身后缩压低；美式遇到字母 r 时常卷舌读 /ɑːr/。',spellings:'ar, a',examples:['car','start','ask']},
      {ipa:'ɒ',us:'ɑː',tag:'短元音 · 英圆唇/美展唇',tip:'英式双唇微圆短促读 /ɒ/；美式通常不圆唇，开口读作 /ɑː/。',spellings:'o',examples:['hot','box','clock']},
      {ipa:'ɔː',us:'ɔː / ɔːr',tag:'长元音 · 后圆唇',tip:'双唇收圆前突，舌身后缩；美式含 r 时常带卷舌色彩。',spellings:'or, al, aw',examples:['port','short','walk']},
      {ipa:'ʊ',us:'ʊ',tag:'短元音 · 后次高',tip:'双唇微圆但放松、不前突，发音短促，区别于紧而长的 /uː/。',spellings:'oo, u',examples:['book','full','put']},
      {ipa:'uː',us:'uː',tag:'长元音 · 后高圆唇',tip:'双唇收小而圆并略微前突，舌后部抬高，音长饱满。',spellings:'oo, u_e, ue',examples:['food','moon','rule']},
      {ipa:'ʌ',us:'ʌ',tag:'短元音 · 中央偏低',tip:'口腔自然微开，双唇放松不圆，短促轻快。',spellings:'u, o',examples:['cup','bus','trust']},
      {ipa:'ɜː',us:'ɝː',tag:'长元音 · 中央元音',tip:'英式舌身平放于口腔中部不卷舌；美式舌尖向硬腭轻卷读 /ɝː/。',spellings:'er, ir, ur, or',examples:['work','bird','turn']},
      {ipa:'ə',us:'ə / ɚ',tag:'弱元音 · 非重读',tip:'英语最常见的非重读弱化元音（Schwa），口型完全放松、轻短带过。',spellings:'a, e, o, er',examples:['about','better','water']}
    ]
  },
  {
    name:'双元音',
    items:[
      {ipa:'eɪ',us:'eɪ',tag:'合口双元音',tip:'由 /e/ 平滑滑向 /ɪ/，前重后轻，口型由半开收向微扁。',spellings:'a_e, ai, ay',examples:['cake','rain','day']},
      {ipa:'aɪ',us:'aɪ',tag:'合口双元音',tip:'由饱满的 /a/ 滑向 /ɪ/，下颌由开到合，滑动清晰。',spellings:'i_e, igh, y',examples:['time','light','drive']},
      {ipa:'ɔɪ',us:'ɔɪ',tag:'合口双元音',tip:'由圆唇的 /ɔ/ 滑向扁唇的 /ɪ/，前长后短。',spellings:'oi, oy',examples:['voice','join','point']},
      {ipa:'əʊ',us:'oʊ',tag:'合口双元音 · 英美差异',tip:'英式由中央 /ə/ 滑向 /ʊ/；美式起点更圆，由 /o/ 滑向 /ʊ/。',spellings:'o_e, oa, ow',examples:['home','code','boat']},
      {ipa:'aʊ',us:'aʊ',tag:'合口双元音',tip:'由前开的 /a/ 滑向微圆的 /ʊ/，双唇逐渐收拢。',spellings:'ou, ow',examples:['cloud','house','now']},
      {ipa:'ɪə',us:'ɪr',tag:'集中双元音',tip:'英式由 /ɪ/ 滑向中央 /ə/；美式直接滑向卷舌音 /r/。',spellings:'ear, eer, ere',examples:['clear','near','here']},
      {ipa:'eə',us:'er',tag:'集中双元音',tip:'英式由 /e/ 滑向 /ə/；美式读作 /e/ 接卷舌 /r/。',spellings:'are, air, ear',examples:['care','share','pair']},
      {ipa:'ʊə',us:'ʊr',tag:'集中双元音',tip:'英式由 /ʊ/ 滑向 /ə/（部分口音并入 /ɔː/）；美式接卷舌 /r/。',spellings:'ure, our',examples:['sure','pure','tour']}
    ]
  },
  {
    name:'清浊辅音',
    items:[
      {ipa:'p',us:'p',tag:'清辅音 · 双唇爆破（配 /b/）',tip:'双唇紧闭后突然放开送气，声带不振动。',spellings:'p, pp',examples:['plan','pay','cap']},
      {ipa:'b',us:'b',tag:'浊辅音 · 双唇爆破（配 /p/）',tip:'口型与 /p/ 相同，但爆破时声带振动、送气较弱。',spellings:'b, bb',examples:['bad','back','book']},
      {ipa:'t',us:'t',tag:'清辅音 · 齿龈爆破（配 /d/）',tip:'舌尖抵上齿龈后弹开送气；美式在两元音间非重读时常闪音化。',spellings:'t, tt',examples:['team','time','better']},
      {ipa:'d',us:'d',tag:'浊辅音 · 齿龈爆破（配 /t/）',tip:'舌尖抵上齿龈爆破，声带振动。',spellings:'d, dd',examples:['day','drive','code']},
      {ipa:'k',us:'k',tag:'清辅音 · 软腭爆破（配 /ɡ/）',tip:'舌后部抵住软腭后突然放开送气，声带不振动。',spellings:'c, k, ck',examples:['cat','key','check']},
      {ipa:'ɡ',us:'ɡ',tag:'浊辅音 · 软腭爆破（配 /k/）',tip:'发音位置同 /k/，声带振动。',spellings:'g, gg',examples:['gate','graph','dog']},
      {ipa:'f',us:'f',tag:'清辅音 · 唇齿摩擦（配 /v/）',tip:'上齿轻触下唇内侧，气流从唇齿缝隙摩擦而出，声带不振动。',spellings:'f, ff, ph',examples:['fan','fast','phone']},
      {ipa:'v',us:'v',tag:'浊辅音 · 唇齿摩擦（配 /f/）',tip:'保持上齿轻触下唇并振动声带，切勿用双唇发成 /w/。',spellings:'v',examples:['van','voice','drive']},
      {ipa:'θ',us:'θ',tag:'清辅音 · 齿间摩擦（配 /ð/）',tip:'舌尖轻触上下齿之间送气摩擦，声带不振动，不同于齿后的 /s/。',spellings:'th',examples:['thin','think','three']},
      {ipa:'ð',us:'ð',tag:'浊辅音 · 齿间摩擦（配 /θ/）',tip:'舌尖轻触齿间并振动声带，常见于代词、冠词等语法功能词。',spellings:'th',examples:['this','they','either']},
      {ipa:'s',us:'s',tag:'清辅音 · 齿龈摩擦（配 /z/）',tip:'舌尖靠近上齿龈背面，气流从窄缝嘶嘶流出，声带不振动。',spellings:'s, ss, c(e/i)',examples:['see','sit','safe']},
      {ipa:'z',us:'z',tag:'浊辅音 · 齿龈摩擦（配 /s/）',tip:'舌位同 /s/，发音时声带持续振动。',spellings:'z, s',examples:['zoo','use','desert']},
      {ipa:'ʃ',us:'ʃ',tag:'清辅音 · 腭龈摩擦（配 /ʒ/）',tip:'双唇略微前突收圆，舌叶抬向硬腭前端送气，类似轻柔的“嘘”。',spellings:'sh, ti, ci',examples:['ship','share','action']},
      {ipa:'ʒ',us:'ʒ',tag:'浊辅音 · 腭龈摩擦（配 /ʃ/）',tip:'口型舌位同 /ʃ/，同时振动声带。',spellings:'si, s',examples:['vision','version','measure']},
      {ipa:'tʃ',us:'tʃ',tag:'清辅音 · 破擦音（配 /dʒ/）',tip:'由舌尖抵齿龈过渡到 /ʃ/ 摩擦一次完成，声带不振动。',spellings:'ch, tch',examples:['check','chart','change']},
      {ipa:'dʒ',us:'dʒ',tag:'浊辅音 · 破擦音（配 /tʃ/）',tip:'口型同 /tʃ/，发音时声带振动。',spellings:'j, g(e/i), dge',examples:['job','join','bridge']}
    ]
  },
  {
    name:'其他辅音',
    items:[
      {ipa:'m',us:'m',tag:'浊辅音 · 双唇鼻音',tip:'双唇紧闭，软腭下垂，气流从鼻腔共鸣流出；在词尾注意双唇合拢。',spellings:'m, mm, mb',examples:['map','team','climb']},
      {ipa:'n',us:'n',tag:'浊辅音 · 齿龈鼻音',tip:'舌尖贴住上齿龈阻挡口腔气流，让声音从鼻腔发出。',spellings:'n, nn, kn',examples:['name','near','knife']},
      {ipa:'ŋ',us:'ŋ',tag:'浊辅音 · 软腭鼻音',tip:'舌后部抬起贴住软腭，嘴巴微开，鼻腔共鸣，末尾不要多读出 /ɡ/。',spellings:'ng, n(k)',examples:['ring','song','think']},
      {ipa:'h',us:'h',tag:'清辅音 · 声门摩擦',tip:'口腔畅通无阻碍，气流轻柔呵出，不要像汉语“喝”那样刮擦软腭。',spellings:'h, wh',examples:['hot','home','help']},
      {ipa:'l',us:'l',tag:'浊辅音 · 舌侧音',tip:'元音前（清晰 l）舌尖抵上齿龈；词尾或辅音前（含糊 l）舌后部略抬。',spellings:'l, ll',examples:['light','plan','full']},
      {ipa:'r',us:'r',tag:'浊辅音 · 齿龈近音',tip:'舌尖向上齿龈后方卷起但绝不接触上膛，双唇略收圆。',spellings:'r, rr, wr',examples:['right','rain','write']},
      {ipa:'w',us:'w',tag:'浊辅音 · 双唇半元音',tip:'双唇先收小而圆如 /uː/，随即迅速滑向后面的元音，不咬下唇。',spellings:'w, wh',examples:['web','walk','white']},
      {ipa:'j',us:'j',tag:'浊辅音 · 硬腭半元音',tip:'舌前部向硬腭抬起如 /i/，迅速滑向后续元音。',spellings:'y, u',examples:['yes','use','cube']}
    ]
  }
];

const phonicsRules = [
  {id:'short-a',group:'短元音与静音 e',pattern:'a（闭音节）',sound:'/æ/',title:'短元音 a',rule:'单音节中“辅音 + a + 辅音”构成闭音节时，a 常读大开口短音 /æ/。',note:'例外：wash、watch 在 w 后常读 /ɒ/（美 /ɑː/）；ask 在英式中读 /ɑː/。',words:['cat','map','plan','bad']},
  {id:'short-e',group:'短元音与静音 e',pattern:'e / ea（短音）',sound:'/e/',title:'短元音 e',rule:'闭音节中的字母 e（及部分词中的 ea 如 bread、head）常读 /e/。',note:'注意口型适中，比 /æ/ 开口小。',words:['bed','pen','check','web']},
  {id:'short-i',group:'短元音与静音 e',pattern:'i（闭音节）',sound:'/ɪ/',title:'短元音 i',rule:'闭音节中单个字母 i 常读短促放松的 /ɪ/。',note:'例外：find、kind、child 中 ld/nd 前的 i 常读长音 /aɪ/。',words:['sit','ship','skill','thin']},
  {id:'short-ou',group:'短元音与静音 e',pattern:'o / u（闭音节）',sound:'/ɒ/·/ɑː/ 与 /ʌ/',title:'短元音 o 与 u',rule:'闭音节 o 常读 /ɒ/（美 /ɑː/），闭音节 u 常读中央短元音 /ʌ/。',note:'例外：put、full、push 中的 u 读 /ʊ/。',words:['hot','box','cup','trust']},
  {id:'magic-a',group:'短元音与静音 e',pattern:'a_e',sound:'/eɪ/',title:'静音 e · 长音 a',rule:'词尾不发音的 e 使前面的元音字母 a 读字母本音 /eɪ/（如 cap → cape）。',note:'例外：have /hæv/ 仍读短元音。',words:['cake','name','safe','cape']},
  {id:'magic-i',group:'短元音与静音 e',pattern:'i_e',sound:'/aɪ/',title:'静音 e · 长音 i',rule:'词尾静音 e 让前面的 i 读双元音 /aɪ/。',note:'例外：give、live（动词）读短音 /ɪ/。',words:['time','bike','drive','white']},
  {id:'magic-ou',group:'短元音与静音 e',pattern:'o_e / u_e',sound:'/əʊ/·/oʊ/ 与 /juː/·/uː/',title:'静音 e · 长音 o 与 u',rule:'o_e 常读 /əʊ/（美 /oʊ/）；u_e 常读 /juː/ 或在 r/l/j 后读 /uː/。',note:'例外：come、love、some 中的 o_e 读 /ʌ/。',words:['home','code','cube','rule']},
  {id:'ee-ea',group:'元音组合',pattern:'ee / ea',sound:'/iː/',title:'长元音组合 ee 与 ea',rule:'ee 几乎稳定读长音 /iː/；ea 最常读 /iː/。',note:'注意 ea 在部分高频词中读 /e/（head）或 /eɪ/（great, break）。',words:['see','tree','team','seat']},
  {id:'ai-ay',group:'元音组合',pattern:'ai / ay',sound:'/eɪ/',title:'双元音组合 ai 与 ay',rule:'ai 常出现在词中，ay 常出现在词尾，都读 /eɪ/。',note:'例外：said /sed/ 读短元音。',words:['rain','train','day','pay']},
  {id:'oa-ow',group:'元音组合',pattern:'oa / ow',sound:'/əʊ/ · 美 /oʊ/',title:'组合 oa 与 ow（长 o）',rule:'oa 常位于词中读 /əʊ/（美 /oʊ/）；ow 在 snow、grow、show 等词中也读该音。',note:'ow 另一常见读音是 /aʊ/（如 now、how），需结合常见词记忆。',words:['boat','road','snow']},
  {id:'oo-pair',group:'元音组合',pattern:'oo',sound:'/uː/ 或 /ʊ/',title:'双写字母 oo 的长短两读',rule:'多数词读长音 /uː/（food, moon）；在 k 前及 good、foot、wood 中常读短音 /ʊ/。',note:'极少数词如 blood、flood 读 /ʌ/。',words:['food','moon','book','fool']},
  {id:'ou-ow',group:'元音组合',pattern:'ou / ow / igh',sound:'/aʊ/ 与 /aɪ/',title:'常见复合组合 ou、ow 与 igh',rule:'ou/ow 常读 /aʊ/；igh 中 gh 不发音，整体读 /aɪ/。',note:'igh 后常接 t，如 light、right、night。',words:['cloud','house','now','light']},
  {id:'r-ar-or',group:'r 控元音',pattern:'ar / or',sound:'/ɑː(r)/ 与 /ɔː(r)/',title:'r 控元音 ar 与 or',rule:'元音接 r 时受 r 影响改变音质：ar 常读 /ɑː(r)/，or 常读 /ɔː(r)/。',note:'在 w 后读音会偏移：war 读 /wɔː(r)/，work 中的 or 读 /ɜː/（美 /ɝː/）。',words:['car','start','port','short']},
  {id:'r-er-ir-ur',group:'r 控元音',pattern:'er / ir / ur',sound:'/ɜː/ · 美 /ɝː/',title:'同音三组合 er、ir、ur',rule:'重读音节中的 er、ir、ur 发音相同，英式读 /ɜː/，美式卷舌读 /ɝː/；词尾非重读 er 弱化为 /ə/（美 /ɚ/）。',note:'如 server 首节重读 /ˈsɜː/，末节弱读 /və/。',words:['server','bird','turn','water']},
  {id:'digraph-sh-ch',group:'辅音与词尾',pattern:'sh / ch / th',sound:'/ʃ/ · /tʃ/ · /θ, ð/',title:'核心二合辅音 sh、ch、th',rule:'两个辅音字母合并代表单个辅音：sh 读 /ʃ/，ch 常读 /tʃ/，th 读清音 /θ/ 或浊音 /ð/。',note:'ch 源自希腊语词根时常读 /k/（如 schedule 美音、technical）。',words:['ship','check','think','this']},
  {id:'digraph-ph-silent',group:'辅音与词尾',pattern:'ph / kn / wr / mb',sound:'/f/ 与静音辅音',title:'字母组合 ph 与常见静音字母',rule:'ph 稳定读 /f/；词首 kn- 的 k、wr- 的 w 不发音；词尾 -mb 的 b 不发音。',note:'看到词首 kn-/wr- 直接从 /n/、/r/ 起音。',words:['phone','graph','knife','write','climb']},
  {id:'suffix-tion',group:'辅音与词尾',pattern:'-tion / -sion',sound:'/ʃən/ · /ʒən/',title:'高频名词后缀 -tion 与 -sion',rule:'-tion 稳定读 /ʃən/；元音后的 -sion 常浊化读 /ʒən/，重音通常落在它们前一个音节上。',note:'掌握此规律可快速读准大量多音节抽象名词。',words:['action','station','version','vision']}
];

const accentShowcases = [
  {word:'schedule',tag:'词首 sch 读法差异'},
  {word:'privacy',tag:'首音节 i 长短差异'},
  {word:'either',tag:'ei 双元音/长元音差异'},
  {word:'water',tag:'r 卷舌与美式 t 闪音'},
  {word:'better',tag:'词尾 er 与 t 闪音'},
  {word:'ask',tag:'英 /ɑː/ 与美 /æ/'},
  {word:'hot',tag:'英圆唇 /ɒ/ 与美 /ɑː/'},
  {word:'car',tag:'词尾 r 是否卷舌'},
  {word:'work',tag:'中央元音卷舌差异'},
  {word:'home',tag:'双元音起点 /əʊ/ 与美 /oʊ/'}
];

const confusableGroups = [
  {id:'ship-sheep',category:'发音易混',words:['ship','sheep'],
    tip:'元音长短与松紧：ship /ʃɪp/ 口型略松短促；sheep /ʃiːp/ 舌位更高、嘴角舒展且音更长。',
    sentences:[
      {sentence:'The cargo _____ arrived at the port on time.',answer:'ship',zh:'那艘货轮准时抵达了港口。'},
      {sentence:'Several white _____ were grazing on the hill.',answer:'sheep',zh:'几只白羊正在山坡上吃草。（sheep 单复数同形）'}
    ]},
  {id:'bed-bad',category:'发音易混',words:['bed','bad'],
    tip:'前元音开口度：bed /bed/ 下颌微开；bad /bæd/ 下颌明显下放、嘴角向两侧拉开。',
    sentences:[
      {sentence:'He went to _____ early after the long flight.',answer:'bed',zh:'长途飞行后他早早去睡觉了。'},
      {sentence:'Skipping backups is a _____ habit.',answer:'bad',zh:'不做备份是个坏习惯。'}
    ]},
  {id:'full-fool',category:'发音易混',words:['full','fool'],
    tip:'后元音松紧：full /fʊl/ 双唇放松短促；fool /fuːl/ 双唇收小前突、音长饱满。',
    sentences:[
      {sentence:'The disk is almost _____, so please clean old logs.',answer:'full',zh:'磁盘快满了，请清理旧日志。'},
      {sentence:'Do not let a polite scam email _____ you.',answer:'fool',zh:'别被看似礼貌的诈骗邮件愚弄。'}
    ]},
  {id:'thin-sin',category:'发音易混',words:['thin','sin'],
    tip:'舌尖位置：thin /θɪn/ 舌尖需轻触上下齿边缘送气；sin /sɪn/ 舌尖留在齿背后面。',
    sentences:[
      {sentence:'Wear a jacket—that shirt is too _____ for winter.',answer:'thin',zh:'穿件外套吧，那件衬衫在冬天太薄了。'},
      {sentence:'In the story, greed was treated as a serious _____.',answer:'sin',zh:'在故事里，贪婪被视为严重的罪过。'}
    ]},
  {id:'fan-van',category:'发音易混',words:['fan','van'],
    tip:'清浊对比：两者都是上齿轻触下唇；fan /fæn/ 仅送气不振声带，van /væn/ 声带明显振动。',
    sentences:[
      {sentence:'Turn on the cooling _____ when the room gets warm.',answer:'fan',zh:'房间变热时请打开风扇。'},
      {sentence:'The delivery _____ parked outside the office.',answer:'van',zh:'送货厢式车停在办公室外面。'}
    ]},
  {id:'walk-work',category:'发音易混',words:['walk','work'],
    tip:'元音与卷舌：walk 英 /wɔːk/ 美 /wɑːk/（字母 l 不发音）；work 英 /wɜːk/ 美 /wɝːk/（美音卷舌明显）。',
    sentences:[
      {sentence:'Let us take a short _____ after lunch.',answer:'walk',zh:'午饭后我们去散一小会儿步吧。'},
      {sentence:'She finished her _____ before the meeting started.',answer:'work',zh:'她在会议开始前完成了工作。'}
    ]},
  {id:'light-right',category:'发音易混',words:['light','right'],
    tip:'舌尖动作：light /laɪt/ 舌尖抵住上齿龈；right /raɪt/ 舌尖向后上方微卷、不碰上膛。',
    sentences:[
      {sentence:'Please turn off the _____ before leaving the room.',answer:'light',zh:'离开房间前请关灯。'},
      {sentence:'You made the _____ decision under pressure.',answer:'right',zh:'你在压力下做出了正确的决定。'}
    ]},
  {id:'cap-cup',category:'发音易混',words:['cap','cup'],
    tip:'开口位置：cap /kæp/ 舌前压低、嘴角拉开；cup /kʌp/ 舌居中、双唇自然放松微开。',
    sentences:[
      {sentence:'He wore a baseball _____ in the bright sun.',answer:'cap',zh:'他在强烈的阳光下戴了一顶棒球帽。'},
      {sentence:'Would you like a _____ of hot tea?',answer:'cup',zh:'你想喝一杯热茶吗？'}
    ]},
  {id:'desert-dessert',category:'形近与重音',words:['desert','dessert'],
    tip:'重音与拼写：desert（沙漠，单 s）重读第一音节 /ˈdez.ət/；dessert（甜点，双 s）重读第二音节 /dɪˈzɜːt/。',
    sentences:[
      {sentence:'Very little rain falls in the _____ all year.',answer:'desert',zh:'沙漠里全年降雨极少。'},
      {sentence:'We shared chocolate cake for _____ after dinner.',answer:'dessert',zh:'晚饭后我们分吃了巧克力蛋糕作甜点。'}
    ]},
  {id:'quiet-quite',category:'形近与重音',words:['quiet','quite'],
    tip:'音节数不同：qui·et /ˈkwaɪ.ət/ 有两个音节（形容词“安静的”）；quite /kwaɪt/ 只有一个音节（副词“相当”）。',
    sentences:[
      {sentence:'Please keep _____ while others are taking the test.',answer:'quiet',zh:'他人考试期间请保持安静。'},
      {sentence:'The new configuration is _____ easy to maintain.',answer:'quite',zh:'新配置维护起来相当容易。'}
    ]},
  {id:'accept-except',category:'形近与重音',words:['accept','except'],
    tip:'首音节与词性：accept /əkˈsept/ 是动词“接受”；except /ɪkˈsept/ 常作介词/连词“除……之外”。',
    sentences:[
      {sentence:'Did the server _____ the new client certificate?',answer:'accept',zh:'服务器接受新的客户端证书了吗？'},
      {sentence:'Every service passed the check _____ the legacy node.',answer:'except',zh:'除了旧节点外，所有服务都通过了检查。'}
    ]},
  {id:'affect-effect',category:'形近与重音',words:['affect','effect'],
    tip:'常见用法：affect /əˈfekt/ 常作及物动词“影响”；effect /ɪˈfekt/ 常作名词“效果、结果”。',
    sentences:[
      {sentence:'High latency can directly _____ user experience.',answer:'affect',zh:'高延迟会直接影响用户体验。'},
      {sentence:'The policy update will take _____ next Monday.',answer:'effect',zh:'这项策略更新将于下周一生效。'}
    ]},
  {id:'adapt-adopt',category:'形近与重音',words:['adapt','adopt'],
    tip:'中间元音与含义：adapt /əˈdæpt/（含 a，适应/改编）；adopt /əˈdɒpt/·/əˈdɑːpt/（含 o，采用/收养）。',
    sentences:[
      {sentence:'Engineers quickly _____ to new development tools.',answer:'adapt',zh:'工程师很快适应了新的开发工具。'},
      {sentence:'The team decided to _____ a stricter review process.',answer:'adopt',zh:'团队决定采用更严格的评审流程。'}
    ]},
  {id:'complement-compliment',category:'形近与重音',words:['complement','compliment'],
    tip:'拼写记忆：complement（含 e，与 complete 同源，“补充”）；compliment（含 i，“称赞、恭维”）。',
    sentences:[
      {sentence:'Visual charts _____ the written learning report well.',answer:'complement',zh:'可视化图表很好地补充了书面学习报告。'},
      {sentence:'She received a sincere _____ on her clear presentation.',answer:'compliment',zh:'她因清晰的演讲收到了真诚的称赞。'}
    ]},
  {id:'principal-principle',category:'形近与重音',words:['principal','principle'],
    tip:'同音异形（均读 /ˈprɪn.sə.pəl/）：principal 表“主要的；校长”；principle 仅作名词表“原则、原理”。',
    sentences:[
      {sentence:'Security was the _____ reason for upgrading the protocol.',answer:'principal',zh:'安全是升级该协议的主要原因。'},
      {sentence:'Least privilege is a core security _____.',answer:'principle',zh:'最小权限是一项核心安全原则。'}
    ]},
  {id:'stationary-stationery',category:'形近与重音',words:['stationary','stationery'],
    tip:'同音异形：stationary（-ary，形容词“静止的”）；stationery（-ery，联想 paper，名词“文具”）。',
    sentences:[
      {sentence:'Wait until the train is completely _____ before stepping out.',answer:'stationary',zh:'请等列车完全停稳后再下车。'},
      {sentence:'Envelopes and pens are kept in the office _____ cabinet.',answer:'stationery',zh:'信封和笔存放在办公室文具柜里。'}
    ]}
];

function splitSingleWord(raw) {
  const lower = raw.toLowerCase();
  const known = phoneticLexicon.get(lower);
  if (known) {
    const parts = known[0].split('·');
    let offset = 0;
    return parts.map(part => {
      const slice = raw.slice(offset,offset + part.length);
      offset += part.length;
      return slice || part;
    });
  }
  if (raw.length <= 3) return [raw];
  const isVowel = i => {
    const ch = lower[i];
    if ('aeiou'.includes(ch)) {
      if (ch === 'u' && lower[i - 1] === 'q' && i + 1 < lower.length && 'aeiouy'.includes(lower[i + 1])) return false;
      return true;
    }
    return ch === 'y' && i > 0 && !(i + 1 < lower.length && 'aeiou'.includes(lower[i + 1]));
  };
  const nuclei = [];
  for (let i = 0; i < lower.length;) {
    if (!isVowel(i)) { i++; continue; }
    let end = i + 1;
    const three = lower.slice(i,i + 3), two = lower.slice(i,i + 2);
    if (three === 'eau' || (three === 'iou' && 'ctsx'.includes(lower[i - 1] || ''))) end = i + 3;
    else if (['ee','ea','ai','ay','oa','oe','oo','ou','ow','oi','oy','au','aw','eu','ew','ie','ei','ui'].includes(two) && isVowel(i + 1)) end = i + 2;
    else if ((two === 'ia' || two === 'io') && 'ctsx'.includes(lower[i - 1] || '') && lower.slice(i,i + 3) === 'ion') end = i + 2;
    nuclei.push([i,end]);
    i = end;
  }
  if (nuclei.length <= 1) return [raw];
  const last = nuclei.at(-1);
  if (last[0] === lower.length - 1 && lower[last[0]] === 'e' && !isVowel(lower.length - 2)) {
    const cLe = lower.length >= 4 && lower.endsWith('le') && !isVowel(lower.length - 3) && !lower.endsWith('ckle');
    if (cLe) last[0] = lower.length - 2;
    else nuclei.pop();
  } else if (nuclei.length > 1 && lower.endsWith('ed') && last[0] === lower.length - 2 && !/[td]ed$/.test(lower) && !isVowel(lower.length - 3)) {
    nuclei.pop();
  }
  if (nuclei.length <= 1) return [raw];
  const onsets3 = new Set(['str','spr','scr','spl','thr','chr','phr']);
  const onsets2 = new Set(['bl','br','ch','cl','cr','dr','fl','fr','gl','gr','ph','pl','pr','qu','sc','sh','sk','sl','sm','sn','sp','st','sw','th','tr','tw','wh','wr']);
  const cuts = [];
  for (let k = 0; k < nuclei.length - 1; k++) {
    const leftEnd = nuclei[k][1], rightStart = nuclei[k + 1][0], gap = rightStart - leftEnd;
    if (gap <= 0) { cuts.push(rightStart); continue; }
    if (gap === 1) { cuts.push(lower[leftEnd] === 'x' ? leftEnd + 1 : leftEnd); continue; }
    const cluster = lower.slice(leftEnd,rightStart);
    if (cluster.endsWith('ck') || cluster.endsWith('tch') || cluster.endsWith('dge')) cuts.push(rightStart);
    else if (gap >= 3 && onsets3.has(cluster.slice(-3))) cuts.push(rightStart - 3);
    else if (onsets2.has(cluster.slice(-2))) cuts.push(rightStart - 2);
    else cuts.push(rightStart - 1);
  }
  const result = [];
  let pos = 0;
  for (const cut of cuts) {
    if (cut > pos && cut < raw.length) { result.push(raw.slice(pos,cut)); pos = cut; }
  }
  result.push(raw.slice(pos));
  return result;
}

function splitSyllables(input) {
  const clean = String(input || '').trim().replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g,'');
  if (!clean || clean.length > 45 || !/^[a-z]+(?:-[a-z]+)*$/i.test(clean)) return [];
  return clean.split('-').flatMap(splitSingleWord);
}

function matchPhonics(word) {
  const lower = String(word || '').trim().toLowerCase();
  if (!/^[a-z]+(?:-[a-z]+)*$/.test(lower)) return [];
  const checks = [
    [/(?:tion|sion)$/,'suffix-tion'],[/^(?:kn|wr)|mb$/,'digraph-ph-silent'],[/ph/,'digraph-ph-silent'],
    [/(?:sh|ch|th)/,'digraph-sh-ch'],[/(?:er|ir|ur)/,'r-er-ir-ur'],[/(?:ar|or)/,'r-ar-or'],
    [/(?:ee|ea)/,'ee-ea'],[/(?:ai|ay)/,'ai-ay'],[/oa/,'oa-ow'],[/oo/,'oo-pair'],[/(?:ou|ow|igh)/,'ou-ow'],
    [/a[^aeiouy]e$/,'magic-a'],[/i[^aeiouy]e$/,'magic-i'],[/[ou][^aeiouy]e$/,'magic-ou'],
    [/^[^aeiouy]*a[^aeiouy]+$/,'short-a'],[/^[^aeiouy]*e[^aeiouy]+$/,'short-e'],
    [/^[^aeiouy]*i[^aeiouy]+$/,'short-i'],[/^[^aeiouy]*[ou][^aeiouy]+$/,'short-ou']
  ];
  const seen = new Set(), hits = [];
  for (const [regex,id] of checks) {
    if (seen.has(id) || !regex.test(lower)) continue;
    const rule = phonicsRules.find(item => item.id === id);
    if (rule) { seen.add(id); hits.push({id:rule.id,pattern:rule.pattern,sound:rule.sound,title:rule.title}); }
    if (hits.length >= 4) break;
  }
  return hits;
}

function extractDictionaryIPA(text='') {
  const clean = v => v.slice(1,-1).trim();
  const ukMatch = text.match(/(?:英|UK|BrE)\s*(\/[^/\n]{1,60}\/|\[[^\]\n]{1,60}\])/i);
  const usMatch = text.match(/(?:美|US|AmE)\s*(\/[^/\n]{1,60}\/|\[[^\]\n]{1,60}\])/i);
  if (ukMatch || usMatch) {
    const uk = ukMatch ? clean(ukMatch[1]) : '', us = usMatch ? clean(usMatch[1]) : uk;
    return {uk:uk || us, us:us || uk};
  }
  const all = [...text.slice(0,240).matchAll(/\/([^/\n]{1,60})\//g)].map(m => m[1].trim()).filter(Boolean);
  return all.length ? {uk:all[0], us:all[1] || all[0]} : null;
}

function analyzeWordPhonetics(input, dictText='', fallbackMeaning='') {
  const clean = String(input || '').trim().replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g,'');
  if (!clean || clean.length > 45 || !/^[a-z]+(?:-[a-z]+)*$/i.test(clean)) {
    throw new Error('请输入单个英文单词（1–45 个字母，可含连字符）。');
  }
  const lower = clean.toLowerCase(), syllables = splitSyllables(clean);
  const known = phoneticLexicon.get(lower);
  const fromDict = !known && dictText ? extractDictionaryIPA(dictText) : null;
  const uk = known ? known[1] : fromDict?.uk || '', us = known ? known[2] : fromDict?.us || '';
  const firstLine = (dictText || fallbackMeaning || '').split('\n')[0].trim().slice(0,120);
  return {
    word:clean, lower, syllables, joined:syllables.join('·'), count:syllables.length,
    uk, us, differs:Boolean(uk && us && uk !== us),
    meaning:known ? known[3] : firstLine, phonics:matchPhonics(clean),
    source:known ? '内置词表' : fromDict ? '词典音标 + 规则分节' : '规则推测分节'
  };
}

function confusableAudioPool(category='') {
  return confusableGroups.filter(group => {
    if (category && group.category !== category) return false;
    const [a,b] = group.words.map(w => phoneticLexicon.get(w));
    return a && b && (a[1] !== b[1] || a[2] !== b[2]);
  });
}

function confusableContextPool(category='') {
  return confusableGroups
    .filter(group => !category || group.category === category)
    .flatMap(group => group.sentences.map(item => ({
      groupId:group.id, category:group.category, options:group.words.slice(), tip:group.tip, ...item
    })));
}


