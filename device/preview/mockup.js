// The design of the screens, copied from issue #78. compare.mjs draws it to compare with ours.
// Change it only together with the design.
/* Every screen is 240 x 240, the device's own pixels. Drawn larger here so it stays sharp. */
const C={black:'#000000',white:'#ffffff',grey:'#a9b0b8',line:'#353a40',yellow:'#f9c22b',light:'#ffd765',dark:'#dea014',pink:'#ff9d94',mint:'#7fd3ab',green:'#1f7a5c',blue:'#5cabf5',ink:'#17191c',wood:'#efd0a4',lead:'#6b747d',eraser:'#ee9f94'};
const XC='"XC",sans-serif',SANS='"Sans",sans-serif';
const S={clock:`800 118px ${XC}`,big:`800 52px ${XC}`,name:`700 32px ${XC}`,small:`600 20px ${SANS}`};
const two=n=>String(n).padStart(2,'0');
const words=s=>{const m=Math.floor(s/60),h=Math.floor(m/60);return h?(m%60?`${h} h ${m%60} min`:`${h} h`):`${m} min`};
function draw(cv,v){
  const k=cv.width/240,c=cv.getContext('2d');c.setTransform(k,0,0,k,0,0);
  const box=(x,y,w,h,f,r=0)=>{c.fillStyle=f;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()};
  const text=(s,x,y,f,font,a='left',max)=>{c.font=font;c.fillStyle=f;c.textAlign='left';if(max)while(c.measureText(s).width>max&&s.length>2)s=s.replace(/…$/,'').slice(0,-1).trimEnd()+'…';const w=c.measureText(s).width;c.fillText(s,a==='right'?x-w:a==='center'?x-w/2:x,y);return w};
  /* Each digit has its own place, so nothing shifts as time passes. */
  const digits=(s,x,y,f,font,cell,colon,on=true)=>{c.font=font;for(const ch of s){const w=ch===':'?colon:cell;if(ch!==':'||on){c.fillStyle=f;c.textAlign='center';c.fillText(ch,x+w/2,ch===':'?y-6:y)}x+=w}c.textAlign='left';return x};
  /* A label touches the edge of the screen beside its key. */
  const tab=(side,mid,s,bg,fg)=>{c.font=S.small;const w=Math.max(34,c.measureText(s).width+22),x=side==='r'?240-w:0;box(x,mid-16,w,32,bg,side==='r'?[4,0,0,4]:[0,4,4,0]);text(s,x+w/2,mid+7,fg,S.small,'center')};
  const arrow=(side,mid)=>{const x=side==='r'?206:0;box(x,mid-16,34,32,C.line,side==='r'?[4,0,0,4]:[0,4,4,0]);const d=side==='r'?1:-1,m=x+17;c.strokeStyle=C.white;c.lineWidth=3;c.lineCap=c.lineJoin='round';c.beginPath();c.moveTo(m-3*d,mid-6);c.lineTo(m+3*d,mid);c.lineTo(m-3*d,mid+6);c.stroke()};
  const battery=()=>{box(204,16,22,13,C.grey,3);box(226,20,3,5,C.grey,1);box(206,18,18,9,C.black,1);box(207,19,16*v.bat,7,v.bat<.2?C.pink:C.white,1)};
  /* The pencil. Its point is at (0,0) and its body runs to the left. */
  const pencil=(L,h,{face,plain}={})=>{const er=h*.5,fe=h*.5,cone=h*.95,b=-L+er+fe,e=-cone,t=h/3;
    box(-L,-h/2,er+1,h,C.eraser,[h*.28,0,0,h*.28]);box(-L+er,-h/2,fe,h,'#2f9a74');box(-L+er+fe*.4,-h/2,fe*.2,h,C.yellow);
    box(b,-h/2,e-b+.5,h,C.yellow);box(b,-h/2,e-b+.5,t,C.light);box(b,h/2-t,e-b+.5,t,C.dark);
    const tri=(x,f)=>{c.fillStyle=f;c.beginPath();c.moveTo(x,x/cone*h/2);c.lineTo(0,0);c.lineTo(x,-x/cone*h/2);c.fill()};tri(-cone,C.wood);tri(-cone*.36,plain?C.ink:C.lead);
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
  if(v.state==='week'){text('This week',12,33,C.mint,S.name);battery();text(words(v.week.reduce((a,b)=>a+b,0)),12,86,C.yellow,S.big);
    const top=Math.max(3600,...v.week);v.week.forEach((s,i)=>{const x=16+i*31,L=s/top*96;box(x,206,22,2,C.line);if(s)at(x+11,206-Math.max(24,L),-Math.PI/2,()=>pencil(Math.max(24,L),20));text('MTWTFSS'[i],x+11,230,i===v.today_i?C.white:C.grey,S.small,'center')});return}
  if(v.state==='ready'){
    text(v.date,12,31,C.grey,S.small);battery();tab('r',OK,'Start',C.green,C.white);
    at(96,68,v.calm?0:bob*.02,()=>pencil(80,24,{face:'asleep'}));zzz(104,62,C.grey);
    digits(v.time,120-(4*44+22)/2,152+8,C.white,`800 104px ${XC}`,44,22,v.calm||t%2<1.3);
    if(v.many){arrow('l',PREV);arrow('r',NEXT)}text(v.journal,120,195,C.mint,S.name,'center',156);
    text('Today '+words(v.today),120,228,v.today?C.yellow:C.grey,S.small,'center');return}
  if(v.state==='saved'){
    text('Saved',12,33,C.mint,S.name);battery();tab('r',OK,'Done',C.green,C.white);
    const m=Math.floor(v.secs/60),h=Math.floor(m/60);let x=12;const f=`800 96px ${XC}`;for(const [n,u] of h?[[h,'h'],[m%60,'min']]:[[m,'min']]){x+=text(String(n),x,150,C.yellow,f)+5;x+=text(u,x,150,C.yellow,S.name)+10}
    gauge('Today',v.today,7200,182,168);gauge('Week',v.week.reduce((a,b)=>a+b,0),36000,216,168);
    at(196,226-(v.calm?0:Math.abs(Math.sin(t*4))*14),Math.PI/2-.12*bob,()=>pencil(62,26,{face:'happy'}));return}
  /* Practicing and paused share one layout, so the numbers never move. */
  const run=v.state==='run',col=run?C.yellow:C.pink;
  text(v.journal,12,33,C.mint,S.name,'left',v.offline?96:180);if(v.offline){box(118,10,76,26,C.white,4);text('Offline',156,29,C.ink,S.small,'center')}battery();
  text(run?v.type:'Paused',12,72,run?C.grey:C.pink,S.small);
  tab('r',OK,run?'Pause':'Resume',run?C.pink:C.yellow,C.ink);
  const hh=Math.floor(v.secs/3600),mm=two(Math.floor(v.secs/60)%60),end=digits(`${hh}:${mm}`,8,168,col,S.clock,50,24);
  digits(two(Math.floor(v.secs)%60),end+4,119,run?C.white:C.grey,`700 48px ${XC}`,21,10);
  if(run){staff(12,198,216,v.frac,v.parts,C.yellow);const x=12+216*v.frac;at(x+1,222-(v.calm?0:(1+Math.sin(t*7))*4),Math.PI+(-.95+(v.calm?0:Math.sin(t*3.5)*.05)),()=>pencil(54,17,{face:'awake'}))}
  else{tab('r',204,'Finish',C.blue,C.ink);text('Break '+words(v.rest),12,195,C.pink,S.small);at(80,222,0,()=>pencil(64,18,{face:'asleep'}));zzz(90,229,C.pink,8)}
}
