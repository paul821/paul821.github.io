(function(){
  /* ---------- Content. `w` names the matching entry in works-data.js; other fields override it. ---------- */
  var NODES=[
    {id:'statement',kind:'root',q:'Using data as a lens to rationalize the irrational and uncover the unknown.'},

    {id:'thesis',kind:'line',from:['statement'],w:'Honors Thesis',q:'What weakens a floating currency?',stat:'Preprint',tech:['Honors thesis','Northwestern Economics'],
      full:'Fiscal Debasement, Global Risk, and the Modern-Day Depreciation of Floating-Rate Currencies: 2001-2025',
      d:'Tests three channels of depreciation, global risk, fiscal debasement, and sovereign risk, on a panel of 16 floating currencies. <a href="workfiles/Kim_Thesis_OnlineAppendix.pdf" target="_blank" rel="noopener">Online appendix</a> · <a href="https://doi.org/10.21985/n2-5tq4-gv92" target="_blank" rel="noopener">Northwestern archive</a> · <a href="https://ssrn.com/abstract=7754500" target="_blank" rel="noopener">SSRN</a>.'},
    {id:'debt',kind:'line',from:['thesis'],w:'Does Debt Weaken a Currency Faster at High Levels?',q:'Does debt weaken a currency faster at high levels?',stat:'Preprint',
      why:'The thesis tested three channels together. This paper takes the fiscal channel alone and tests its shape.'},
    {id:'benchmark',kind:'line',from:['debt'],w:'Baseball',q:'Do batters swing as often as they should?',stat:'In preparation',y:'2026',link:'Essay on Substack',tech:['Zero-sum stochastic game','Backward induction','Statcast'],
      why:'A currency has no agreed rational benchmark to measure against. An at-bat does, because the game can be solved.',
      d:'Models the at-bat with the bases loaded and two outs in the bottom of the ninth as a two-player zero-sum stochastic game, solves it, and compares the equilibrium swing rate with what batters do.'},
    {id:'bias',kind:'line',from:['debt'],after:'benchmark',q:'Which bias explains the gap?',t:'Baseball: the behavioral paper',stat:'In preparation',y:'2026',tech:['Loss aversion','Probability weighting','Level-k reasoning'],
      why:'The companion paper measures the departure from the benchmark. This one asks what produces it.',
      d:'Gives the batter loss aversion, distorted probabilities, and bounded reasoning, and lets held-out prediction of the swing decision choose among them.'},
    {id:'next',kind:'line next',from:['benchmark','bias'],q:'What if investors learn by watching each other?',t:'Next: exchange rates with agents who learn',stat:'Planned',y:'',
      why:'This brings the baseball design back to currencies: set the rational benchmark, then measure the departure.',
      d:'Treats the exchange rate as the outcome of investors, firms, governments, and central banks, each choosing among a few actions and learning from what the others do.'},

    {id:'naloxone',kind:'model',from:['statement'],w:'Buehler Center - Health Policy Pipeline',q:'Which neighborhoods will open the door to naloxone outreach?',t:'Naloxone outreach',stat:'Conditionally accepted, Journal of Urban Health',y:'2026',link:'Code',
      full:'Predicting Community Uptake of Naloxone Outreach using Machine Learning: Evidence from the Block-by-Block Program in Illinois',
      why:'Parker, S., Kim, C. P., Huang, X., Beidas, R. S., and Mason, M.',
      d:'An elastic-net pipeline with bootstrap stability selection that screens more than 1,600 community-level predictors for the ones that predict uptake.'},
    {id:'clt',kind:'model',from:['statement'],after:'naloxone',q:'Fitting an epidemic model to hospital data',t:'CLT epidemic calibration',stat:'Ongoing, with David Morton',y:'since 2025',
      d:'Calibrates an influenza transmission model to hospital admissions in Austin, Texas, with Professor David Morton at Northwestern IEMS. The project has three parts: the calibration pipeline, a dashboard for the model outputs, and a hospital-admissions simulator.'},
    {id:'clt-pipeline',kind:'leaf',from:['clt'],w:'CLT Calibration Pipeline',q:'Calibration pipeline'},
    {id:'clt-visualizer',kind:'leaf',from:['clt'],w:'CLT Visualizer',q:'Visualizer'},
    {id:'clt-simulator',kind:'leaf',from:['clt'],w:'Hospital Admissions Simulator',q:'Hospital admissions simulator'}
  ];
  /* The scatterplot: [id, works title, short label, domain, setting]. Dates come from works-data.js. */
  var SETTINGS=['Coursework','Team, client, or job','Independent','High school'];
  var DOMAINS=['Markets and finance','Economics and strategy','Operations and engineering','People and culture','Health','Sports','Nature'];
  [
    ['ieee','Economic Indicator Forecasts (IEEE)','Economic indicators, IEEE',0,3],
    ['tesla-vol','Tesla Volatility Project','Tesla volatility',0,2],
    ['macro','RA Macroeconomic Data Analysis','Macro-financial data',0,1],
    ['options','IEMS 373 - Financial Engineering','FedEx options strategy',0,0],
    ['portfolio','Portfolio Optimizer (KELLG Investments)','Portfolio optimizer',0,0],
    ['lvmh','LVMH: Investment Thesis and Outlook','LVMH thesis',0,2],
    ['cvs','CVS Health: 45-Day Outlook','CVS outlook',0,2],
    ['tesla-ford','Tesla v Ford: EV Truck Competitive Analysis','Tesla v Ford trucks',0,2],
    ['aapl','AAPL 12-Month Outlook','Apple outlook',0,2],
    ['kellogg328','KELLG_MA 328 - Competitive Strategy','Competitive strategy',1,0],
    ['econ324','ECON 324 - Western Economic History','Fertility in rich countries',1,0],
    ['econ349','ECON 349 - Industrial Economics Report','Industrial economics',1,0],
    ['church','How the Catholic Church Diagnosed Economic Disruption from the Steam Engine to GPT','The Church and technology',1,2],
    ['holt','Holt-Winters Forecasting Model','Holt-Winters forecasting',2,3],
    ['dtc','DTC Project','Quarantine housing design',2,0],
    ['cpc','IEMS 394 - Client Project Challenge','Homebuilder client project',2,0],
    ['datafest','DataFest City Fit Score Predictor','DataFest city fit score',2,1],
    ['forecaster','Time Series Forecaster (IEMS 382)','Time series forecaster',2,0],
    ['p2p','Panel to the People - Website','Panel to the People',3,1],
    ['iems340','IEMS 340 - Field Project Methods','Photography and identity',3,0],
    ['iems342','IEMS 342 - Organizational Behavior','Organizational behavior',3,0],
    ['german','GERMAN 246 - German Culture Report','German culture report',3,0],
    ['nesarc','NESARC Alcohol Epidemiology Analysis','Alcohol and parole',4,3],
    ['epilepsy','Epilepsy Foundation - Events Map','Epilepsy training map',4,1],
    ['periodicity','Periodicity of Franchise Performances','Franchise periodicity',5,3],
    ['allstar','MLB All-Star Predictor','MLB All-Star predictor',5,2],
    ['waves','Waves','Waves',6,2]
  ].forEach(function(e){NODES.push({id:e[0],kind:'dot',w:e[1],q:e[2],domain:e[3],setting:e[4]});});
  var MAP=NODES.filter(function(n){return n.kind!=='dot';}),DOTS=NODES.filter(function(n){return n.kind==='dot';});
  MAP.push({id:'more',kind:'leaf more',from:['statement'],q:'Everything else, plotted over time ↓'});

  var byId={},works={};
  WORKS.forEach(function(w){works[w.t]=w;});
  NODES.concat(MAP.slice(-1)).forEach(function(n){
    byId[n.id]=n;
    if(n.w){var w=works[n.w];if(!w)throw new Error('research.js: no works-data entry called "'+n.w+'"');
      ['u','s','y','d','tech'].forEach(function(k){if(n[k]===undefined)n[k]=w[k];});n.t=n.t||w.t;}
  });
  byId.benchmark.t='Baseball: the equilibrium paper';
  function kids(n){return NODES.filter(function(m){return m.from&&m.from.indexOf(n.id)>=0;});}

  /* ---------- Layout, in map units ---------- */
  function layoutWide(){
    var L={w:2450,h:900,pos:{},labels:[],edges:[]},p=L.pos;
    p.statement=[0,60,460,400];
    p.thesis=[600,130,400,260];p.debt=[1080,130,400,260];p.benchmark=[1560,45,400,200];p.bias=[1560,275,400,200];p.next=[2040,130,410,260];
    p.naloxone=[600,610,620,190];p.clt=[1300,610,480,190];
    ['clt-pipeline','clt-visualizer','clt-simulator'].forEach(function(k,i){p[k]=[1900,612+i*66,550,54];});
    L.labels.push([600,40,'Behavior against the rational benchmark',1],[600,562,'Models for decisions',3]);
    function e(to,d,o,c){L.edges.push({to:to,d:d,o:o,c:c||''});}
    e('thesis','M460 260H600',1,'line');e('debt','M1000 260H1080',2,'line');
    e('benchmark','M1480 260H1520V145H1560',3,'line');e('bias','M1480 260H1520V375H1560',3,'line');
    e('next','M1960 145H2000V260H2040',4,'line');e('next','M1960 375H2000V260H2040',4,'line');
    e('naloxone','M230 460V525H570V705H600',2);e('clt','M230 460V525H1260V705H1300',2);
    [0,1,2].forEach(function(i){e(['clt-pipeline','clt-visualizer','clt-simulator'][i],'M1780 705H1840V'+(613+i*66)+'H1900',4);});
    p.more=[600,846,620,54];e('more','M230 460V873H588',3);
    return L;
  }
  function layoutTall(){
    var L={w:720,h:0,pos:{},labels:[],edges:[]},p=L.pos,y=0,from=0;
    function put(id,x,h,o,c){p[id]=[x,y,720-x,h];if(id!=='statement')L.edges.push({to:id,d:'M'+(x-34)+' '+from+'V'+(y+h/2)+'H'+x,o:o,c:c||''});from=y+h/2;y+=h;}
    function label(t,o){L.labels.push([0,y,t,o]);y+=60;from=y-10;}
    put('statement',0,230,0);y+=70;
    label('Behavior against the benchmark',1);
    ['thesis','debt','benchmark','bias','next'].forEach(function(k,i){put(k,50,190,i+1,'line');y+=28;});
    y+=50;label('Models for decisions',2);
    put('naloxone',50,230,3);y+=28;put('clt',50,180,3);y+=20;from=y-20;
    ['clt-pipeline','clt-visualizer','clt-simulator'].forEach(function(k){put(k,110,88,4);});
    y+=50;put('more',0,88,5);L.edges.pop();
    L.h=y+30;return L;
  }

  /* ---------- Drawing ---------- */
  var stage=document.getElementById('stage'),world=document.getElementById('world'),panel=document.getElementById('panel'),shade=document.getElementById('shade');
  var L,tall,current=null,els={};
  function delay(o){return 'calc('+(0.25+o*0.22).toFixed(2)+'s)';}
  function draw(){
    tall=window.innerWidth<900;document.documentElement.classList.toggle('tall',tall);
    L=tall?layoutTall():layoutWide();
    world.style.width=L.w+'px';world.style.height=L.h+'px';
    var h='<svg class="edges" width="'+L.w+'" height="'+L.h+'" aria-hidden="true">';
    L.edges.forEach(function(e){h+='<path pathLength="1" class="'+e.c+'" data-to="'+e.to+'" style="--d:'+delay(e.o)+'" d="'+e.d+'"/>';});
    h+='</svg>';
    L.labels.forEach(function(l){h+='<div class="label" style="left:'+l[0]+'px;top:'+l[1]+'px;--d:'+delay(l[3])+'">'+l[2]+'</div>';});
    MAP.forEach(function(n){
      var b=L.pos[n.id],o=(L.edges.filter(function(e){return e.to===n.id;})[0]||{o:0}).o;
      h+='<button class="node '+n.kind+'" data-id="'+n.id+'" style="left:'+b[0]+'px;top:'+b[1]+'px;width:'+b[2]+'px;height:'+b[3]+'px;--d:'+delay(o+.6)+'"><span class="q">'+n.q+'</span>'
        +(n.stat?'<span class="s">'+n.stat+'</span>':'')+'</button>';
    });
    world.innerHTML=h;els={};
    Array.prototype.forEach.call(world.querySelectorAll('.node'),function(b){els[b.dataset.id]=b;b.addEventListener('click',function(){go(b.dataset.id);});});
  }

  /* ---------- Camera ---------- */
  function camera(n){
    var sw=stage.clientWidth,sh=stage.clientHeight,k,x,y;
    if(tall){k=(sw-40)/L.w;x=20;y=24;stage.style.height=stage.classList.contains('open')?Math.ceil(L.h*k+48)+'px':'';}
    else if(n){var b=L.pos[n.id],pw=panel.offsetWidth,ph=panel.offsetHeight;k=Math.min(pw/b[2],2.4);x=sw/2-(b[0]+b[2]/2)*k;y=(sh-ph)/2-b[1]*k;}
    else{k=Math.min((sw-72)/L.w,(sh-56)/L.h);x=(sw-L.w*k)/2;y=(sh-L.h*k)/2;}
    world.style.transform='translate('+x+'px,'+y+'px) scale('+k+')';
  }
  function light(n){
    var on={};(function up(m){on[m.id]=1;(m.from||[]).forEach(function(i){up(byId[i]);});})(n);
    if(n.after)on[n.after]=1;
    if(n.kind!=='root')kids(n).forEach(function(m){on[m.id]=1;});
    MAP.forEach(function(m){els[m.id].classList.toggle('lit',!!on[m.id]);els[m.id].classList.toggle('here',m===n);});
    Array.prototype.forEach.call(world.querySelectorAll('.edges path'),function(p){p.classList.toggle('lit',!!on[p.dataset.to]);});
  }

  /* ---------- Panel ---------- */
  function kin(label,list){return list.length?'<div>'+label+list.map(function(m){return '<button data-go="'+m.id+'">'+(m.kind==='root'?'Research statement':m.q)+'</button>';}).join('')+'</div>':'';}
  function html(n){
    var h='',short=n.kind==='leaf'||n.kind==='dot';
    if(n.kind==='root'){
      h='<h2>'+n.q+'</h2><p>I aspire to construct data-driven models of complex systems, like exchange rate dynamics, that help people make better decisions by investigating where the standard approach of people inside the system behaving rationally breaks down. Most models of a dynamic system assume its agents optimize and read information the same way, leading to unexplained parts often being dismissed as noise. I want to bring back the residual into discussion, systematically analyzing how real behavior departs from the rational benchmark, and modeling this departure to elucidate how much of the seemingly irrational can be recovered.</p><button class="go" data-go="map">Open the map</button>';
    }else{
      var stat=[n.stat||(n.kind==='dot'?SETTINGS[n.setting]:'CLT project'),n.y].filter(Boolean).join(' · ');
      var links=(n.u?'<a href="'+n.u+'" target="_blank" rel="noopener">'+(n.link||(/\.pdf$/.test(n.u)?'Read the PDF':/github\.com/.test(n.u)?'See it on GitHub':/substack/.test(n.u)?'Read on Substack':'Open it'))+' ↗</a>':'')
        +(n.s?'<a href="'+n.s+'" target="_blank" rel="noopener">Substack ↗</a>':'');
      h='<button class="shut" data-go="map">'+(n.kind==='dot'?'Close':'Back to map')+'</button><div class="stat">'+stat+'</div><h2>'+(short?n.t:n.q)+'</h2>'
        +(n.full?'<div class="full">'+n.full+'</div>':'')+(n.why?'<p>'+n.why+'</p>':'')+(n.d?'<p>'+n.d+'</p>':'')
        +(n.tech&&n.tech.length?'<p class="tech">'+n.tech.join(', ')+'</p>':'')+(links?'<div class="acts">'+links+'</div>':'')
        +'<div class="kin'+(n.kind==='dot'?' many':'')+'">'+(n.kind==='dot'?kin('More in '+DOMAINS[n.domain].toLowerCase(),DOTS.filter(function(m){return m!==n&&m.domain===n.domain;}))
          :kin('Comes from',n.from.map(function(i){return byId[i];}))+kin(n.id==='clt'?'Parts':'Leads to',kids(n)))+'</div>';
    }
    return h;
  }
  function fill(n){panel.className='panel '+n.kind;panel.innerHTML=html(n);panel.scrollTop=0;}
  function follow(ev){var b=ev.target.closest('[data-go]');if(b)go(b.dataset.go);}
  panel.addEventListener('click',follow);
  var dialog=document.getElementById('dialog');
  dialog.addEventListener('click',function(ev){if(ev.target===dialog)go('map');else follow(ev);});
  dialog.addEventListener('cancel',function(ev){ev.preventDefault();go('map');});
  dialog.addEventListener('close',function(){if(current&&current.kind==='dot')go('map');}); /* Escape can close it without a cancel event */
  shade.addEventListener('click',function(){go('map');});

  function show(id,instant){
    var n=byId[id]||null,prev=current;
    if(id==='more'){stage.classList.add('open');document.getElementById('over-time').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});return;}
    if(n&&n.kind==='dot'){
      if(current&&current.kind!=='dot'||instant)show('map',true);
      current=n;dialog.innerHTML=html(n);if(!dialog.open)dialog.showModal();dialog.scrollTop=0;return;
    }
    if(dialog.open||prev&&prev.kind==='dot'){dialog.close();current=null;var dot=prev&&plot.querySelector('[data-id="'+prev.id+'"]');if(!n){if(dot)dot.focus({preventScroll:true});return;}prev=null;}
    current=n;
    world.classList.toggle('cut',!!instant);
    panel.style.transition=instant?'none':'';
    panel.style.setProperty('--wait',instant||tall?'0s':'.55s');
    panel.classList.remove('on');shade.classList.remove('on');
    if(n&&n.kind==='root'&&!stage.classList.contains('open')){/* first view: only the rectangle */}
    else stage.classList.add('open');
    if(n){fill(n);light(n);stage.classList.add('focus');camera(n);void panel.offsetWidth;panel.classList.add('on');if(n.kind!=='root')shade.classList.add('on');
      if(!instant)panel.focus({preventScroll:true});}
    else{stage.classList.remove('focus');camera(null);if(prev&&!instant&&els[prev.id])els[prev.id].focus({preventScroll:true});}
  }
  function go(id){
    var plain=byId[id]&&byId[id].kind!=='dot'&&id!=='more'||id==='map'&&!dialog.open;
    if(location.hash==='#'+id)show(id);else location.hash=id;
    if(!tall&&plain)window.scrollTo({top:Math.min(window.scrollY,stage.offsetTop)});
  }
  window.addEventListener('hashchange',function(){show(location.hash.slice(1)||'statement');});
  document.addEventListener('keydown',function(ev){
    if(ev.key==='Escape'&&current&&!dialog.open)go('map');
    if(current&&(ev.key==='ArrowRight'||ev.key==='ArrowLeft')){var set=current.kind==='dot'?DOTS:MAP.slice(0,-1),i=set.indexOf(current)+(ev.key==='ArrowRight'?1:-1);if(set[i]){ev.preventDefault();go(set[i].id);}}
  });
  var timer,lastW=window.innerWidth;
  window.addEventListener('resize',function(){clearTimeout(timer);timer=setTimeout(function(){
    if(plot.clientWidth!==plotW)drawPlot();
    if((window.innerWidth<900)!==tall){stage.style.height='';draw();if(current)light(current);}
    else if(tall&&window.innerWidth===lastW)return;
    lastW=window.innerWidth;world.classList.add('cut');camera(current);},120);});

  /* ---------- Scatterplot: time across, domain down ---------- */
  var plot=document.getElementById('plot'),tip=document.getElementById('tip'),key=document.getElementById('key'),plotW=0,only=null;
  var T0=2018,T1=2027,SEASON={Winter:.12,Spring:.37,Summer:.62,Fall:.85},MONTH={Jan:0,Feb:1,Mar:2,Apr:3,May:4,Jun:5,Jul:6,Aug:7,Sep:8,Oct:9,Nov:10,Dec:11};
  function when(y){ /* 'Spring 2025', 'Mar 2026', '2018', or an academic year such as '2021-22' */
    var m=y.match(/^(\w+) (\d{4})$/);
    if(m)return +m[2]+(m[1] in SEASON?SEASON[m[1]]:(MONTH[m[1]]+.5)/12);
    return /-/.test(y)?parseInt(y,10)+1:+y+.5;
  }
  var pen=document.createElement('canvas').getContext('2d');
  function drawPlot(){
    var W=plotW=plot.clientWidth,small=W<760,left=small?14:212,right=W-(small?14:6),lane=small?30:27,y=34,h='';
    function X(t){return left+(t-T0)/(T1-T0)*(right-left);}
    pen.font='400 14px Jost, sans-serif';
    DOMAINS.forEach(function(name,d){
      var lanes=[],top=y+(small?30:8),items='';
      DOTS.filter(function(n){return n.domain===d;}).sort(function(a,b){return when(a.y)-when(b.y);}).forEach(function(n){
        var x=X(when(n.y)),w=small?15:pen.measureText(n.q).width+18,flip=!small&&x+w>right,a=small?x-15:flip?x-w:x-10,b=small?x+15:flip?x+10:x+w,i=0;
        while(lanes[i]&&lanes[i].some(function(s){return a<s[1]+10&&b>s[0]-10;}))i++;
        (lanes[i]=lanes[i]||[]).push([a,b]);
        items+='<button class="dot set'+n.setting+(flip?' flip':'')+'" data-id="'+n.id+'" aria-label="'+n.t+', '+n.y+', '+SETTINGS[n.setting]+'" style="top:'+(top+i*lane)+'px;height:'+lane+'px;'+(flip?'right:'+(W-x-10):'left:'+(x-(small?15:10)))+'px"><i></i>'+(small?'':'<span>'+n.q+'</span>')+'</button>';
      });
      var bottom=top+lanes.length*lane+8;
      h+='<div class="row" style="top:'+y+'px;height:'+(bottom-y)+'px"><b>'+name+'</b></div>'+items;y=bottom;
    });
    var grid='';for(var t=T0;t<T1;t++)grid+='<div class="yr" style="left:'+X(t)+'px;width:'+(X(t+1)-X(t))+'px">'+(small?'’'+String(t).slice(2):t)+'</div>';
    plot.className='plot'+(small?' small':'');plot.style.height=y+'px';plot.innerHTML=grid+h;sift();
  }
  function sift(){
    Array.prototype.forEach.call(plot.querySelectorAll('.dot'),function(b){b.classList.toggle('off',only!==null&&byId[b.dataset.id].setting!==only);});
    Array.prototype.forEach.call(key.children,function(b,i){b.setAttribute('aria-pressed',only===i);});
  }
  key.innerHTML=SETTINGS.map(function(s,i){return '<button class="set'+i+'" data-i="'+i+'"><i></i>'+s+'</button>';}).join('');
  key.addEventListener('click',function(ev){var b=ev.target.closest('button');if(b){only=only===+b.dataset.i?null:+b.dataset.i;sift();}});
  plot.addEventListener('click',function(ev){var b=ev.target.closest('.dot');if(b)go(b.dataset.id);});
  function hint(ev){
    var b=ev.target.closest&&ev.target.closest('.dot');
    if(!b||ev.pointerType==='touch'){tip.hidden=true;return;}
    var n=byId[b.dataset.id],p=plot.getBoundingClientRect(),m=b.querySelector('i').getBoundingClientRect();
    tip.innerHTML='<b>'+n.t+'</b>'+n.y+' · '+SETTINGS[n.setting];tip.hidden=false;
    tip.style.left=Math.max(0,Math.min(m.left-p.left-12,p.width-tip.offsetWidth))+'px';
    tip.style.top=(m.top-p.top-tip.offsetHeight-10)+'px';
  }
  plot.addEventListener('pointerover',hint);plot.addEventListener('focusin',hint);
  plot.addEventListener('pointerleave',function(){tip.hidden=true;});plot.addEventListener('focusout',function(){tip.hidden=true;});

  /* ---------- List ---------- */
  var groups=[['Papers',MAP.filter(function(n){return /line/.test(n.kind);})],['Models for decisions',MAP.filter(function(n){return n.kind==='model'||n.id.indexOf('clt-')===0;})]]
    .concat(DOMAINS.map(function(d,i){return [d,DOTS.filter(function(n){return n.domain===i;})];}));
  document.getElementById('list').innerHTML=groups.map(function(g){return '<section><h2>'+g[0]+'</h2><ul>'+g[1].map(function(n){return '<li><button data-id="'+n.id+'"><span>'+(n.kind==='leaf'||n.kind==='dot'?n.t:n.q)+'</span><span>'+(n.stat?n.stat.split(',')[0]:n.y)+'</span></button></li>';}).join('')+'</ul></section>';}).join('');
  document.getElementById('list').addEventListener('click',function(ev){var b=ev.target.closest('[data-id]');if(b){if(!tall&&byId[b.dataset.id].kind!=='dot')window.scrollTo({top:stage.offsetTop});go(b.dataset.id);}});

  drawPlot();if(document.fonts)document.fonts.load('14px Jost').then(drawPlot);
  draw();show(location.hash.slice(1)||'statement',true);
})();
