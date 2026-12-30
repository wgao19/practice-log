// The design of the screens, copied from issue #78. compare.mjs draws it to compare with ours.
// Change it only together with the design.
/* Every screen is 240 x 240, the device's own pixels. Drawn larger here so it stays sharp. */
const C={black:'#000000',white:'#ffffff',grey:'#a9b0b8',line:'#353a40',yellow:'#f9c22b',pink:'#ff9d94',mint:'#7fd3ab',green:'#1f7a5c',blue:'#5cabf5',ink:'#17191c',wood:'#efd0a4',lead:'#6b747d',eraser:'#ee9f94'};
const XC='"XC",sans-serif',SANS='"Sans",sans-serif';
const S={clock:`800 118px ${XC}`,big:`800 52px ${XC}`,name:`700 32px ${XC}`,small:`600 20px ${SANS}`};
/* The QR code for joining the device's own Wi-Fi: one hexadecimal number for each row of 29 squares. */
const QR='1fc8cf7f,105bb841,174e415d,175a1a5d,1745855d,1054e941,1fd5557f,1b100,1f7d6caa,1d381b56,eb3de8,15ae62d3,4da303c,1b35d336,1574e5a4,fa9a488,13c95e2b,1f181b5a,14ff3cb0,160665d1,16e61dfc,11c314,1fd8fb54,1041b318,175949f8,17541f1b,175f2cfe,105a419a,1fd23e18'.split(',');
const two=n=>String(n).padStart(2,'0');
const words=s=>{const m=Math.floor(s/60),h=Math.floor(m/60);return h?(m%60?`${h} h ${m%60} min`:`${h} h`):`${m} min`};
function draw(cv,v){
  const k=cv.width/240,c=cv.getContext('2d');c.setTransform(k,0,0,k,0,0);
  const box=(x,y,w,h,f,r=0)=>{c.fillStyle=f;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()};
  const text=(s,x,y,f,font,a='left',max)=>{c.font=font;c.fillStyle=f;c.textAlign='left';if(max)while(c.measureText(s).width>max&&s.length>2)s=s.replace(/…$/,'').slice(0,-1).trimEnd()+'…';const w=c.measureText(s).width;c.fillText(s,a==='right'?x-w:a==='center'?x-w/2:x,y);return w};
  /* Each digit has its own place, so nothing shifts as time passes. */
  const digits=(s,x,y,f,font,cell,colon,on=true,hollow=false)=>{c.font=font;for(const ch of s){const w=ch===':'?colon:cell;if(ch!==':'||on){c.fillStyle=f;c.textAlign='center';if(hollow){c.strokeStyle=f;c.lineWidth=9;c.lineJoin='round';c.save();c.beginPath();c.rect(0,0,240,240);c.clip();c.strokeText(ch,x+w/2,ch===':'?y-6:y);c.fillStyle=C.black;c.fillText(ch,x+w/2,ch===':'?y-6:y);c.restore()}else c.fillText(ch,x+w/2,ch===':'?y-6:y)}x+=w}c.textAlign='left';return x};
  /* A label touches the edge of the screen beside its key. */
  const tab=(side,mid,s,bg,fg)=>{c.font=S.small;const w=Math.max(34,c.measureText(s).width+22),x=side==='r'?240-w:0;box(x,mid-16,w,32,bg,side==='r'?[4,0,0,4]:[0,4,4,0]);text(s,x+w/2,mid+7,fg,S.small,'center')};
  const arrow=(side,mid)=>{const x=side==='r'?206:0;box(x,mid-16,34,32,C.line,side==='r'?[4,0,0,4]:[0,4,4,0]);const d=side==='r'?1:-1,m=x+17;c.strokeStyle=C.white;c.lineWidth=3;c.lineCap=c.lineJoin='round';c.beginPath();c.moveTo(m-3*d,mid-6);c.lineTo(m+3*d,mid);c.lineTo(m-3*d,mid+6);c.stroke()};
  const battery=()=>{box(204,16,22,13,C.grey,3);box(226,20,3,5,C.grey,1);box(206,18,18,9,C.black,1);box(207,19,16*v.bat,7,v.bat<.2?C.pink:C.white,1);if(v.plug){c.fillStyle=C.mint;c.beginPath();c.moveTo(196,14);c.lineTo(188,24);c.lineTo(193,24);c.lineTo(190,32);c.lineTo(199,21);c.lineTo(194,21);c.fill()}};
  /* The pencil, in flat blocks like the app's. Its point is at (0,0) and its body runs to the left. */
  const pencil=(L,h,{face,plain}={})=>{const er=h*.5,fe=h*.5,cone=h*.95,b=-L+er+fe,e=-cone;
    const w=cone/3;if(plain){box(-L-2,-h/2-2,e+L+4,h+4,C.ink);box(-cone,-h*.375-2,w+2,h*.75+4,C.ink);box(-cone+w,-h*.25-2,w+2,h*.5+4,C.ink)}box(-L,-h/2,er+.5,h,C.eraser);box(-L+er,-h/2,fe+.5,h,'#2f9a74');box(b,-h/2,e-b+.5,h,C.yellow);box(-cone,-h*.375,w+.5,h*.75,C.wood);box(-cone+w,-h*.25,w+.5,h*.5,C.wood);box(-w,-h*.125,w,h*.25,plain?C.ink:C.lead);
    if(face){const x=e-h*.42;c.fillStyle=c.strokeStyle=C.ink;c.lineWidth=h*.1;c.lineCap='round';for(const s of [-1,1]){c.beginPath();if(face==='asleep'){c.arc(x,s*h*.22,h*.1,-Math.PI/2,Math.PI/2);c.stroke()}else{c.arc(x,s*h*.22,h*.1,0,7);c.fill()}}
      if(face!=='asleep'){c.beginPath();c.arc(x+h*.18,0,h*(face==='happy'?.17:.11),-1.1,1.1);c.stroke()}}};
  const at=(x,y,a,f)=>{c.save();c.translate(x,y);c.rotate(a);f();c.restore()};
  const t=v.t||0,bob=v.calm?0:Math.sin(t*3);
  const zzz=(x,y,f,up=18)=>{for(let i=0;i<3;i++){const p=v.calm?i/3:((t*.35+i/3)%1);c.globalAlpha=v.calm?1:Math.sin(p*Math.PI);text('z',x+p*22,y-p*up,f,`700 ${14+p*8}px ${XC}`)}c.globalAlpha=1};
  const gauge=(label,secs,full,y,x1=228)=>{text(label,12,y+7,C.grey,S.small);const w=x1-82,L=Math.max(26,Math.min(1,secs/full)*w);box(82,y-1,w,2,C.line);at(82+L,y,0,()=>pencil(L,14))};
  const staff=(x,y,w,frac,parts,f)=>{const n=w*frac;for(let i=0;i<5;i++){box(x,y+i*6,w,1,C.line);box(x,y+i*6,n,1.5,f)}
    for(const [a,b] of parts){const l=x+w*a,r=x+w*b;box(l,y-1,r-l,28,C.black);for(let i=0;i<5;i++)box(l,y+i*6,r-l,1,C.line);box(l+2,y+10,r-l-4,5,C.pink);box(l,y+6,2,13,C.pink);box(r-2,y+6,2,13,C.pink)}box(x,y-1,3,27,f)};
  const OK=65,NEXT=184,PREV=184;
  box(0,0,240,240,C.black);
  if(v.state==='pal'){const m=v.mood;if(m==='writing'){for(let i=0;i<5;i++){box(20,132+i*9,200,1,C.line);box(20,132+i*9,100,2,C.yellow)}at(121,168-(v.calm?0:(1+Math.sin(t*7))*6),Math.PI-.95+(v.calm?0:Math.sin(t*3.5)*.05),()=>pencil(112,34,{face:'awake'}))}
    else if(m==='happy')at(120,176-(v.calm?0:Math.abs(Math.sin(t*4))*18),Math.PI/2-.12*bob,()=>pencil(104,40,{face:'happy'}));
    else{at(156,m==='nap'?124:122,v.calm?0:bob*.02,()=>pencil(120,36,{face:'asleep'}));zzz(168,m==='nap'?120:118,m==='nap'?C.pink:C.grey,24)}return}
  if(v.state==='boot'){at(204,92,0,()=>pencil(168,42,{face:'happy'}));text('Practice Log',120,166,C.white,S.big,'center');return}
  const line=(s,y,f=C.grey)=>text(s,12,y,f,S.small);
  if(v.state==='ask'){ /* Counting for 45 minutes without a press. The only screen that fills with yellow. */
    box(0,0,240,240,C.yellow);tab('r',OK,'Pause',C.pink,C.ink);tab('r',NEXT,'Yes',C.black,C.white);
    text(`${Math.floor(v.secs/3600)}:${two(Math.floor(v.secs/60)%60)}`,12,38,C.black,S.name);
    at(100,104,v.calm?.5:.5+bob*.08,()=>pencil(82,26,{face:'awake',plain:true}));
    text('Still',12,160,C.black,S.big);text('playing?',12,208,C.black,S.big);return}
  if(v.state==='askbreak'){box(0,0,240,240,C.pink);tab('r',OK,'Resume',C.yellow,C.ink);tab('r',204,'Finish',C.black,C.white);
    text('Break '+words(v.rest),12,38,C.black,S.name);at(92,76,0,()=>pencil(80,24,{face:'asleep',plain:true}));
    text('Still on',12,150,C.black,S.big);text('a break?',12,198,C.black,S.big);return}
  if(v.state==='setup'){const n=v.step;text('Set up',12,33,C.mint,S.name);text(n+' of 2',228,31,C.grey,S.small,'right');
    if(n===1){tab('r',OK,'Next',C.green,C.white);['On your phone, open','Practice Log, then','Devices. Add this one','and copy its key.'].forEach((x,i)=>line(x,120+i*28,C.white))}
    else{box(48,44,144,144,C.white);QR.forEach((h,y)=>{for(let x=0;x<29;x++)if(parseInt(h,16)>>(28-x)&1)box(62+x*4,58+y*4,4,4,C.black)});text('Scan to join, or type',120,209,C.grey,S.small,'center');text('7k2m9xqd',120,232,C.white,S.small,'center')}return}
  /* One title, one or two lines, and what OK does. */
  if(v.state==='say'){text(v.title,12,33,v.tone==='bad'?C.white:C.mint,S.name,'left',185);battery();if(v.ok)tab('r',OK,v.ok,C.green,C.white);
    at(110,86,v.pal==='asleep'?0:.12*bob*(v.calm?0:1),()=>pencil(88,26,{face:v.pal||'awake'}));v.lines.forEach((x,i)=>line(x,136+i*28,i?C.grey:C.white));return}
  if(v.state==='charging'){text(v.date,12,31,C.grey,S.small);battery();digits(v.time,120-(4*44+22)/2,130,C.white,`800 104px ${XC}`,44,22,true);text(`Charging, ${Math.round(v.bat*100)}%`,120,176,C.mint,S.name,'center');box(30,196,180,14,C.line,2);box(30,196,180*v.bat,14,C.mint,2);return}
  /* A minute after the last press: only the number and one word. The device turns its backlight down; the faded color here stands in for that. */
  if(v.state==='dim'){const on=!v.held;digits(`${Math.floor(v.secs/3600)}:${two(Math.floor(v.secs/60)%60)}`,9,140,on?C.yellow:C.pink,`800 150px ${XC}`,64,30,true,!on);
    text(v.note||(on?'Counting':'Paused, '+words(v.rest)),120,190,on?C.yellow:C.pink,S.name,'center',220);c.globalAlpha=.45;box(0,0,240,240,C.black);c.globalAlpha=1;return}
  if(v.state==='week'){text('This week',12,33,C.mint,S.name);battery();if(v.ring){arrow('l',PREV-118);arrow('r',PREV-118)}text(words(v.week.reduce((a,b)=>a+b,0)),v.ring?44:12,86,C.yellow,S.big);
    const top=Math.max(3600,...v.week);v.week.forEach((s,i)=>{const x=16+i*31,L=s/top*96;box(x,206,22,2,C.line);if(s)at(x+11,206-Math.max(24,L),-Math.PI/2,()=>pencil(Math.max(24,L),20));text('MTWTFSS'[i],x+11,230,i===v.today_i?C.white:C.grey,S.small,'center')});return}
  if(v.state==='ready'){
    text(v.date,12,31,C.grey,S.small);battery();tab('r',OK,'Start',C.green,C.white);
    at(96,68,v.calm?0:bob*.02,()=>pencil(80,24,{face:'asleep'}));zzz(104,62,C.grey);
    digits(v.time,120-(4*44+22)/2,152+8,C.white,`800 104px ${XC}`,44,22,v.calm||t%2<1.3);
    if(v.many){arrow('l',PREV);arrow('r',NEXT)}text(v.journal,120,v.instrument?185:195,C.mint,S.name,'center',156);if(v.instrument)text(v.instrument,120,207,C.white,S.small,'center',156);
    text('Today '+words(v.today),120,v.instrument?231:228,v.today?C.yellow:C.grey,S.small,'center');return}
  if(v.state==='saved'){
    text(v.unsent?'Not sent yet':'Saved',12,33,v.unsent?C.white:C.mint,S.name);battery();tab('r',OK,'Done',C.green,C.white);
    const m=Math.floor(v.secs/60),h=Math.floor(m/60);let x=12;const f=`800 96px ${XC}`;for(const [n,u] of h?[[h,'h'],[m%60,'min']]:[[m,'min']]){x+=text(String(n),x,150,C.yellow,f)+5;x+=text(u,x,150,C.yellow,S.name)+10}
    gauge('Today',v.today,7200,182,168);gauge('Week',v.week.reduce((a,b)=>a+b,0),36000,216,168);
    at(204,232-(v.calm?0:Math.abs(Math.sin(t*4))*8),Math.PI/2-.12*bob,()=>pencil(64,24,{face:'happy'}));return}
  /* Practicing and paused share one layout, so the numbers never move. */
  const run=v.state==='run',col=run?C.yellow:C.pink;
  text(v.journal,12,33,C.mint,S.name,'left',v.offline?96:180);if(v.offline){box(118,10,76,26,C.white,4);text('Offline',156,29,C.ink,S.small,'center')}battery();
  text(v.note||(run?v.instrument||v.type:'Paused'),12,72,v.note?C.white:run?C.grey:C.pink,S.small,'left',136);
  tab('r',OK,run?'Pause':'Resume',run?C.pink:C.yellow,C.ink);
  const hh=Math.floor(v.secs/3600),mm=two(Math.floor(v.secs/60)%60),end=digits(`${hh}:${mm}`,8,168,col,S.clock,50,24,true,!run);
  digits(two(Math.floor(v.secs)%60),end+4,119,run?C.white:C.grey,`700 48px ${XC}`,21,10);
  if(v.recent)tab('l',NEXT+20,'5 min ago',C.line,C.white);
  if(run&&!v.recent){staff(12,198,216,v.frac,v.parts,C.yellow);const x=12+216*v.frac;at(x+1,222-(v.calm?0:(1+Math.sin(t*7))*4),Math.PI+(-.95+(v.calm?0:Math.sin(t*3.5)*.05)),()=>pencil(54,17,{face:'awake'}))}
  else if(!run){tab('r',204,'Finish',C.blue,C.ink);if(v.recent)return;text('Break '+words(v.rest),12,195,C.pink,S.small);at(80,222,0,()=>pencil(64,18,{face:'asleep'}));zzz(90,229,C.pink,8)}
}
