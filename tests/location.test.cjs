const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../script.js','utf8').split('(function init()')[0];
function setup(){
  const els={};
  const context=vm.createContext({DutyStorage:{read:()=>null,write(){}},window:{addEventListener(){}},document:{addEventListener(){},getElementById:id=>els[id]||(els[id]={value:'0'})},setInterval(){},setTimeout(){},clearTimeout(){}});
  vm.runInContext(source,context);
  vm.runInContext("renderPlanTab=()=>{};document.getElementById('planDate').value='2026-11-19'",context);
  return code=>JSON.parse(vm.runInContext('JSON.stringify('+code+')',context));
}
test('vacation returnee who went yesterday waits while another worker is available',()=>{
 const run=setup();
 const who=run('(state.counts.Печерских=1,state.counts.Репин=30,state.catchUp.Печерских={daysAbsent:20},state.journal=[{date:"2026-11-18",location:"Пятая",who:["Печерских"]}],document.getElementById("loc1").value="1",distribute(),state.journal[0].who)');
 assert.ok(!who.includes('Печерских'));
});
test('returnee gains a small place in the queue without consecutive-day trips',()=>{
 const run=setup();
 const scores=run('(state.counts.Печерских=1,state.counts.Репин=10,state.catchUp.Печерских={daysAbsent:5},state.journal=[{date:"2026-11-17",who:["Печерских"]},{date:"2026-11-16",who:["Репин"]}],{returnee:getLocationSortScore("Печерских","2026-11-19"),peer:getLocationSortScore("Репин","2026-11-19")})');
 assert.ok(scores.returnee<scores.peer);
});
test('when everyone went yesterday, distribution still assigns someone',()=>{
 const run=setup();
 const who=run('(state.journal=[{date:"2026-11-18",location:"Пятая",who:state.people.map(p=>p.name)}],document.getElementById("loc1").value="1",distribute(),state.journal[0].who)');
 assert.equal(who.length,1);
});
test('seven slots across two locations reuse one worker and record both trips',()=>{
 const run=setup();
 const entries=run('(document.getElementById("loc1").value="4",document.getElementById("loc2").value="3",distribute(),state.journal.filter(j=>j.date==="2026-11-19"))');
 assert.equal(entries.length,2);assert.equal(entries.reduce((n,j)=>n+j.who.length,0),7);
 assert.equal(new Set(entries.flatMap(j=>j.who)).size,6);
});
test('repeated same-day clicks and loading keep separate journal records',()=>{
 const run=setup();
 const result=run('(document.getElementById("loc1").value="2",document.getElementById("loadingCount").value="3",distribute(),document.getElementById("loc2").value="2",distribute(),{loc:state.journal.filter(j=>j.date==="2026-11-19"),loads:state.loadingJournal.filter(j=>j.date==="2026-11-19")})');
 assert.equal(result.loc.length,2);assert.equal(result.loads.length,1);
 assert.equal(result.loc[0].who.length,2);assert.equal(result.loc[1].who.length,2);
});
test('three daily slots keep the returnee out of consecutive days and report unattainable 30-day equality',()=>{
 const run=setup();
 const result=run('(()=>{state.vacations.Печерских=[{from:"2026-01-01",to:"2026-01-10",type:"отпуск"}];for(let n=0;n<40;n++){document.getElementById("planDate").value=dateOffset("2026-01-01",n);document.getElementById("loc1").value="3";distribute()}return {counts:state.counts,trips:state.journal.filter(j=>j.who.includes("Печерских")).map(j=>j.date).sort(),message:document.getElementById("planResult").innerHTML}})()');
 assert.ok(result.trips.every((date,i)=>i===0 || Date.parse(date)-Date.parse(result.trips[i-1])>=2*86400000));
 assert.ok(result.counts.Печерских<result.counts.Торопов);
 assert.match(result.message,/правиле очереди догнать коллег/);
});
test('manual location works despite a no-location preference',()=>{
 const run=setup();
 const who=run('(state.dayOffs={"2026-11-19":{noLoc:["Репин"]}},state.manualLoc=[{name:"Репин",location:"Пятая"}],distribute(),state.journal[0].who)');
 assert.deepEqual(who,['Репин']);
});
test('one mandatory manual location worker fills one of three requested places',()=>{
 const run=setup();
 const result=run('(state.manualLoc=[{name:"Репин",location:"Автозавод"}],document.getElementById("loc1").value="3",distribute(),state.journal.filter(j=>j.date==="2026-11-19"&&j.location==="Автозавод"))');
 assert.equal(result.reduce((n,j)=>n+j.who.length,0),3);
 assert.equal(result.flatMap(j=>j.who).filter(n=>n==='Репин').length,1);
});
test('impossible thirty-day catch-up is shown instead of silently claiming equality',()=>{
 const run=setup();
 const result=run('(()=>{state.vacations.Печерских=[{from:"2026-01-01",to:"2026-01-10",type:"отпуск"}];for(let n=0;n<40;n++){document.getElementById("planDate").value=dateOffset("2026-01-01",n);document.getElementById("loc1").value="5";distribute()}return {gap:getPeerAverageTrips("Печерских")-state.counts.Печерских,message:document.getElementById("planResult").innerHTML}})()');
 assert.ok(result.gap>0);assert.match(result.message,/правиле очереди догнать коллег/);
});
test('catch-up extra priority is capped at 150 percent of peer trip rate',()=>{
 const run=setup();
 const result=run('(()=>{state.catchUp.Репин={start:"2026-11-01",deadline:"2026-11-30",initialGap:6};state.journal=[{date:"2026-11-01",who:["Репин","Торопов","Печерских","Осинкин","Сабуров","Сурнин"]},{date:"2026-11-03",who:["Репин","Торопов","Печерских","Осинкин","Сабуров","Сурнин"]},{date:"2026-11-05",who:["Репин"]}];return {allowThird:getCatchUpRateAllowance("Репин","2026-11-06"),urgency:getCatchUpUrgency("Репин","2026-11-06")}})()');
 assert.equal(result.allowThird,true);
 const blocked=run('(state.journal.unshift({date:"2026-11-06",who:["Репин"]}),getCatchUpRateAllowance("Репин","2026-11-07"))');
 assert.equal(blocked,false);
});
test('specific location counts do not break global queue ties, and saved total counts do',()=>{
 const run=setup();
 const result=run('(state.people.forEach(p=>state.counts[p.name]=2),state.locCounts.Торопов={Автозавод:100},document.getElementById("loc1").value="1",distribute(),{who:state.journal[0].who,reasons:state.journal[0].reasons})');
 assert.deepEqual(result.who,['Торопов']);assert.match(result.reasons[0],/очередь 1\/6/);
 assert.match(run('(renderJournal(),document.getElementById("journalList").innerHTML)'),/Почему этот состав/);
 const next=setup();
 const name=next('(state.counts.Торопов=10,document.getElementById("loc1").value="1",distribute(),state.journal[0].who[0])');
 assert.equal(name,'Печерских');
});
test('late distribution detects a return and replaces an expired earlier plan',()=>{
 const run=setup();const plan=run('(state.people.forEach(p=>state.counts[p.name]=10),state.counts.Репин=0,state.vacations.Репин=[{from:"2026-11-18",to:"2026-11-18"}],state.catchUp.Репин={start:"2026-09-01",deadline:"2026-09-30",initialGap:5},checkVacationReturn("Репин","2026-11-22"),state.catchUp.Репин)');
 assert.equal(plan.start,'2026-11-19');assert.equal(plan.deadline,'2026-12-18');assert.equal(plan.daysAbsent,1);
 const again=run('(delete state.catchUp.Репин,checkVacationReturn("Репин","2026-11-23"),state.catchUp)');assert.deepEqual(again,{});
});
test('one-day vacation registers on the next calendar day',()=>{const run=setup();assert.equal(run('(state.counts.Торопов=10,state.vacations.Репин=[{from:"2026-11-18",to:"2026-11-18"}],checkVacationReturn("Репин","2026-11-19"),state.catchUp.Репин.start)'),'2026-11-19');});
test('old vacation does not start a new thirty-day period',()=>{const run=setup();assert.deepEqual(run('(state.counts.Торопов=10,state.vacations.Репин=[{from:"2026-09-01",to:"2026-09-18"}],checkVacationReturn("Репин","2026-11-19"),state.catchUp)'),{});});
test('catch-up grants no priority outside its calendar period',()=>{
 const run=setup();const result=run('(state.counts.Торопов=50,state.catchUp.Репин={start:"2026-11-19",deadline:"2026-12-18",initialGap:10},["2026-10-20","2026-12-19"].map(date=>({allow:getCatchUpRateAllowance("Репин",date),urgency:getCatchUpUrgency("Репин",date)})))');
 assert.deepEqual(result,[{allow:false,urgency:0},{allow:false,urgency:0}]);
});
test('editing vacation end recalculates the plan in both directions',()=>{
 const run=setup();run('(state.counts.Торопов=50,state.vacations.Репин=[{from:"2026-11-01",to:"2026-11-18"}],checkVacationReturn("Репин","2026-11-19"),true)');
 const earlier=run('(updateVac("Репин",0,"to","2026-11-15"),checkVacationReturn("Репин","2026-11-16"),state.catchUp.Репин)');
 assert.equal(earlier.start,'2026-11-16');assert.equal(earlier.deadline,'2026-12-15');
 const later=run('(updateVac("Репин",0,"to","2026-11-25"),checkVacationReturn("Репин","2026-11-19"),state.catchUp)');assert.deepEqual(later,{});
 assert.equal(run('(checkVacationReturn("Репин","2026-11-26"),state.catchUp.Репин.start)'),'2026-11-26');
});
test('editing an unrelated future vacation leaves the current plan intact',()=>{
 const run=setup();assert.equal(run('(state.counts.Торопов=50,state.vacations.Репин=[{from:"2026-11-01",to:"2026-11-18"},{from:"2027-01-01",to:"2027-01-10"}],checkVacationReturn("Репин","2026-11-19"),updateVac("Репин",1,"to","2027-01-12"),state.catchUp.Репин.start)'),'2026-11-19');
});
test('photo scenario: 15 trips does not beat 8 or 11 just because last trip was earlier',()=>{
 const run=setup();
 const result=run('(()=>{state.counts={Торопов:8,Репин:11,Осинкин:13,Сурнин:13,Сабуров:14,Печерских:15};state.journal=[{date:"2026-11-14",location:"Автозавод",who:["Печерских"]},{date:"2026-11-18",location:"Пятая",who:["Торопов","Репин","Осинкин","Сурнин","Сабуров"]}]; const prior=JSON.stringify(state.journal); document.getElementById("loc1").value="3";distribute();return {who:state.journal[0].who,oldHistory:JSON.stringify(state.journal.slice(1))===prior,counts:state.counts}})()');
 assert.deepEqual(result.who,['Репин','Осинкин','Торопов']);
 assert.equal(result.counts.Печерских,15);
 assert.equal(result.oldHistory,true);
});
test('ordinary equal counts prefer older trip and previous first does not lead again despite a deficit',()=>{
 const run=setup();
 assert.equal(run('(state.people.forEach(p=>state.counts[p.name]=10),state.journal=[{date:"2026-11-18",who:["Торопов","Репин","Осинкин","Сабуров","Сурнин"]},{date:"2026-11-17",who:["Печерских"]}],document.getElementById("loc1").value="1",distribute(),state.journal[0].who[0])'),'Печерских');
 const next=setup();
 assert.equal(next('(state.people.forEach(p=>state.counts[p.name]=10),state.counts.Торопов=9,state.journal=[{date:"2026-11-18",who:["Торопов"]},{date:"2026-11-17",who:["Печерских","Репин","Осинкин","Сабуров","Сурнин"]}],document.getElementById("loc1").value="1",distribute(),state.journal[0].who[0])'),'Печерских');
});
test('ordinary workload converges from photographed imbalance over changing daily requests',()=>{
 const run=setup();
 const result=run('(()=>{state.counts={Торопов:8,Репин:11,Осинкин:13,Сурнин:13,Сабуров:14,Печерских:15};for(let n=0;n<20;n++){document.getElementById("planDate").value=dateOffset("2026-11-19",n);document.getElementById("loc1").value=String(2+n%2);distribute()}return state.counts})()');
 const counts=Object.values(result);assert.ok(Math.max(...counts)-Math.min(...counts)<=2,JSON.stringify(result));
});
test('two active vacation returns do not turn their deficit into unlimited priority or select the leader unnecessarily',()=>{
 const run=setup();
 const result=run('(()=>{state.counts={Торопов:8,Репин:11,Осинкин:13,Сурнин:13,Сабуров:14,Печерских:15};state.catchUp.Торопов={start:"2026-11-15",deadline:"2026-12-14",initialGap:7};state.catchUp.Репин={start:"2026-11-10",deadline:"2026-12-09",initialGap:4};state.journal=[{date:"2026-11-18",who:["Торопов","Репин"]},{date:"2026-11-15",who:["Осинкин","Сурнин","Сабуров"]},{date:"2026-11-14",who:["Печерских"]}];let before=Object.fromEntries(["Торопов","Репин"].map(n=>[n,getLocationPriority(n,"2026-11-19")]));document.getElementById("loc1").value="3";distribute();return {before,who:state.journal[0].who}})()');
 assert.ok(!result.who.includes('Печерских'));
 assert.ok(result.before.Торопов.effectiveCount>12);
 assert.ok(result.before.Репин.effectiveCount>=11);
});
test('an unavailable worker is not chosen and leading worker can still fill required slots',()=>{
 const run=setup();
 const who=run('(state.counts={Торопов:8,Репин:11,Осинкин:13,Сурнин:13,Сабуров:14,Печерских:15},state.dayOffs={"2026-11-19":{full:["Торопов","Репин","Осинкин","Сурнин"]}},document.getElementById("loc1").value="2",distribute(),state.journal[0].who)');
 assert.deepEqual(who,['Сабуров','Печерских']);
});
test('planned same-click trips consume catch-up allowance and influence projected workload',()=>{
 const run=setup();
 const result=run('(()=>{state.counts.Торопов=1;state.people.filter(p=>p.name!=="Торопов").forEach(p=>state.counts[p.name]=10);state.catchUp.Торопов={start:"2026-11-19",deadline:"2026-12-18",initialGap:9};return {before:getLocationPriority("Торопов","2026-11-19"),after:getLocationPriority("Торопов","2026-11-19",{Торопов:1})}})()');
 assert.equal(result.before.allowance,true);assert.equal(result.after.allowance,false);
 assert.equal(result.after.count,2);assert.equal(result.after.tier,2);
});
test('a strongly lagging employee goes to the middle of six after a trip even across a gap in dates',()=>{
 const run=setup();
 const r=run('(()=>{state.people.forEach(p=>state.counts[p.name]=15);state.counts.Торопов=8;state.journal=[{date:"2026-11-12",who:["Торопов"]}];document.getElementById("loc1").value="3";distribute();return state.journal[0]})()');
 assert.equal(r.who[2],'Торопов');assert.notEqual(r.who[0],'Торопов');
 assert.match(r.reasons[2],/середина очереди, отстаёт/);
});
test('an employee already ahead goes to the very end after a trip',()=>{
 const run=setup();
 const r=run('(()=>{state.people.forEach(p=>state.counts[p.name]=12);state.counts.Печерских=15;state.journal=[{date:"2026-11-18",who:["Печерских"]}];document.getElementById("loc1").value="6";distribute();return state.journal[0]})()');
 assert.equal(r.who[5],'Печерских');assert.match(r.reasons[5],/конец очереди, не отстаёт/);
});
test('a large deficit cannot monopolize first place across consecutive ordinary distributions',()=>{
 const run=setup();
 const result=run('(()=>{state.people.forEach(p=>state.counts[p.name]=20);state.counts.Торопов=0;const heads=[];for(let n=0;n<12;n++){document.getElementById("planDate").value=dateOffset("2026-11-19",n*2);document.getElementById("loc1").value=String(1+n%3);distribute();heads.push(state.journal[0].who[0])}return {heads,counts:state.counts}})()');
 assert.ok(result.heads.every((name,i)=>i===0||name!==result.heads[i-1]),JSON.stringify(result.heads));
 assert.ok(result.counts.Торопов>0);
});
test('a six-person wave followed by one slot can still assign without keeping the previous head',()=>{
 const run=setup();
 const result=run('(()=>{state.people.forEach(p=>state.counts[p.name]=20);state.counts.Торопов=0;document.getElementById("loc1").value="6";distribute();const before=state.journal[0];document.getElementById("loc1").value="1";distribute();return {before,after:state.journal[0]}})()');
 assert.equal(result.before.who.length,6);assert.equal(result.before.who[0],'Торопов');
 assert.equal(result.after.who.length,1);assert.notEqual(result.after.who[0],'Торопов');
});
test('when only the previous worker is available, repeated assignment is still possible',()=>{
 const run=setup();
 const who=run('(state.dayOffs={"2026-11-19":{full:["Репин","Печерских","Сабуров","Сурнин","Осинкин"]}},state.journal=[{date:"2026-11-18",who:["Торопов"]}],document.getElementById("loc1").value="1",distribute(),state.journal[0].who)');
 assert.deepEqual(who,['Торопов']);
});
test('recent date includes earlier clicks and manual trips; batch markers remain distinct',()=>{
 const run=setup();
 const r=run('(()=>{state.manualLoc=[{name:"Репин",location:"Автозавод"}];document.getElementById("loc1").value="2";document.getElementById("loc2").value="2";distribute();const first=state.journal.map(j=>({batch:j.locationBatch,who:j.who}));const wave=lastLocationWave("2026-11-19");document.getElementById("loadingCount").value="3";distribute();const afterLoad=[...lastLocationWave("2026-11-19").members];document.getElementById("loc3").value="1";distribute();return {first,members:[...wave.members],head:wave.first,afterLoad,latest:state.journal[0],newWave:[...lastLocationWave("2026-11-19").members]}})()');
 assert.equal(new Set(r.first.map(j=>j.batch)).size,1);
 assert.equal(r.members.length,4);assert.ok(r.members.includes('Репин'));assert.deepEqual(r.afterLoad,r.members);
 assert.notEqual(r.latest.locationBatch,r.first[0].batch);assert.deepEqual(new Set(r.newWave),new Set([...r.members,...r.latest.who]));
});
test('future dated trips do not alter previous-wave placement for an earlier date',()=>{
 const run=setup();
 const r=run('(()=>{state.journal=[{date:"2026-11-25",who:["Печерских"],locationBatch:9},{date:"2026-11-18",who:["Торопов","Репин"],locationBatch:8}];const w=lastLocationWave("2026-11-19");return {members:[...w.members],first:w.first}})()');
 assert.deepEqual(r,{members:['Торопов','Репин'],first:'Торопов'});
});
test('ordinary imbalance continues to converge under the anti-repeat rule',()=>{
 const run=setup();
 const result=run('(()=>{state.counts={Торопов:8,Репин:11,Осинкин:13,Сурнин:13,Сабуров:14,Печерских:15};for(let n=0;n<40;n++){document.getElementById("planDate").value=dateOffset("2026-11-19",n);document.getElementById("loc1").value=String(2+n%2);distribute()}return state.counts})()');
 const counts=Object.values(result);
 assert.ok(Math.max(...counts)-Math.min(...counts)<=2,JSON.stringify(result));
});
function distributeFixture(initial, needs) {
 const run=setup();run('(()=>{'+initial+';return true})()');
 return run('(()=>{const before=JSON.stringify(state.journal);'+needs.map((n,i)=>`document.getElementById("loc${i+1}").value="${n}";`).join('')+'distribute();const entries=state.journal.filter(j=>j.date==="2026-11-19");return {who:entries.slice().reverse().flatMap(j=>j.who),entries,oldHistory:JSON.stringify(state.journal.filter(j=>j.date!=="2026-11-19"))===before}})()');
}
test('reported case: 3 on one location and 2 plus 1 select Osinkin Pecherskikh Repin',()=>{
 const initial='state.counts={Осинкин:0,Печерских:1,Репин:0,Сурнин:2,Торопов:3,Сабуров:3};state.journal=[{date:"2026-11-17",location:"Пятая",who:["Репин"]}]';
 const expected=['Осинкин','Печерских','Репин'];
 for(const needs of [[3,0,0],[2,0,1],[1,0,2],[1,1,1],[0,0,3]]) {
  const result=distributeFixture(initial,needs);assert.deepEqual(result.who,expected);assert.equal(result.oldHistory,true);
 }
});
test('all partitions of up to six slots preserve queue order including vacation priority',()=>{
 for(const catchUp of [false,true]) for(let total=1;total<=6;total++) {
  const initial='state.counts={Осинкин:10,Печерских:11,Репин:5,Сурнин:12,Торопов:8,Сабуров:13};state.journal=[{date:"2026-11-18",who:["Репин","Торопов"]},{date:"2026-11-16",who:["Осинкин","Сурнин","Печерских","Сабуров"]}];'+(catchUp?'state.catchUp.Репин={start:"2026-11-10",deadline:"2026-12-09",initialGap:7};':'');
  const expected=distributeFixture(initial,[total]).who;
  for(let a=0;a<=total;a++) for(let b=0;b<=total-a;b++) {
   const result=distributeFixture(initial,[a,b,total-a-b]);assert.deepEqual(result.who,expected,JSON.stringify({catchUp,total,a,b}));
  }
 }
});
test('split demand respects absence and keeps mandatory people within the requested total',()=>{
 const initial='state.dayOffs={"2026-11-19":{full:["Сурнин"]}};state.manualLoc=[{name:"Репин",location:"Автозавод"}]';
 const together=distributeFixture(initial,[3]);const split=distributeFixture(initial,[2,0,1]);
 assert.deepEqual(split.who,together.who);assert.equal(split.who.length,3);assert.equal(split.who.filter(n=>n==='Репин').length,1);assert.ok(!split.who.includes('Сурнин'));
});
test('three full locations record every repeat while giving each worker three trips',()=>{
 const result=distributeFixture('',[6,6,6]);assert.equal(result.entries.length,3);
 for(const entry of result.entries) assert.equal(new Set(entry.who).size,6);
 for(const name of new Set(result.who)) assert.equal(result.who.filter(n=>n===name).length,3);
});
test('Fifth receives the first common-queue worker before Autozavod and Fridge',()=>{
 const initial='state.counts={Осинкин:0,Печерских:1,Репин:0,Сурнин:2,Торопов:3,Сабуров:3};state.journal=[{date:"2026-11-17",location:"Пятая",who:["Репин"]}]';
 const result=distributeFixture(initial,[2,0,1]);
 assert.deepEqual(result.entries.find(j=>j.location==='Пятая').who,['Осинкин']);
 assert.deepEqual(result.entries.find(j=>j.location==='Автозавод').who,['Печерских','Репин']);
 const fridge=distributeFixture(initial,[0,2,1]);assert.deepEqual(fridge.entries.find(j=>j.location==='Пятая').who,['Осинкин']);
});
test('mandatory Fifth worker is kept and remaining queue supplies Autozavod',()=>{
 const result=distributeFixture('state.manualLoc=[{name:"Репин",location:"Пятая"}]',[2,0,1]);
 assert.deepEqual(result.entries.filter(j=>j.location==='Пятая').flatMap(j=>j.who),['Репин']);assert.equal(new Set(result.who).size,3);
});
test('cancelled Autozavod returns queue and counters to a Fifth-only distribution',()=>{
 function scenario(needs,cancel) {
  const run=setup();run('(todayIso=()=>"2026-11-19",confirm=()=>true,renderStats=()=>{},true)');
  run('(state.counts={Осинкин:0,Печерских:1,Репин:0,Сурнин:2,Торопов:3,Сабуров:3},state.journal=[{date:"2026-11-17",location:"Пятая",who:["Репин"]}],true)');
  run('(document.getElementById("loc1").value="'+needs+'",document.getElementById("loc3").value="1",distribute(),true)');
  if(cancel) run('(cancelLocationEntry(state.journal.findIndex(j=>j.location==="Автозавод")),true)');
  return run('(()=>{const counts={...state.counts};const fifth=state.journal.find(j=>j.date==="2026-11-19"&&j.location==="Пятая");document.getElementById("planDate").value="2026-11-20";document.getElementById("loc1").value="3";distribute();return {counts,fifth:fifth.who,next:state.journal[0].who}})()');
 }
 assert.deepEqual(scenario(2,true),scenario(0,false));
});
test('cancellation removes only the selected repeat and restores completed catch-up',()=>{
 const run=setup();const result=run('(()=>{todayIso=()=>"2026-11-19";confirm=()=>true;renderStats=()=>{};state.people.forEach(p=>state.counts[p.name]=1);state.counts.Репин=0;state.catchUp.Репин={start:"2026-11-10",deadline:"2026-12-09",initialGap:1};state.manualLoc=[{name:"Репин",location:"Автозавод"}];distribute();const first=state.journal[0];const completed=!state.catchUp.Репин;state.manualLoc=[{name:"Торопов",location:"Автозавод"}];distribute();cancelLocationEntry(state.journal.indexOf(first));return {completed,plan:state.catchUp.Репин,count:state.counts.Репин,remaining:state.journal.map(j=>j.who)}})()');
 assert.equal(result.completed,true);assert.equal(result.plan.start,'2026-11-10');assert.equal(result.count,0);assert.deepEqual(result.remaining,[['Торопов']]);
});

test('a later click on the same date cannot hide an earlier lagging worker from recent placement',()=>{
 const run=setup();
 const result=run('(()=>{state.people.forEach(p=>state.counts[p.name]=20);state.counts.Репин=2;state.journal=[{date:"2026-11-18",location:"Автозавод",who:["Сурнин"],locationBatch:8},{date:"2026-11-18",location:"Пятая",who:["Репин"],locationBatch:7}];document.getElementById("loc3").value="3";distribute();return state.journal[0]})()');
 assert.equal(result.who[2],'Репин');
 assert.match(result.reasons[2],/середина очереди, отстаёт/);
});

test('next-date queue is invariant to all click partitions of the same trip sequence, with catch-up retained',()=>{
 const names=['Репин','Торопов','Осинкин','Сурнин'];
 for(const catchUp of [false,true]) {
  let expected;
  for(let mask=0;mask<8;mask++) {
   const groups=[[]];names.forEach((name,i)=>{groups.at(-1).push(name);if(i<3&&(mask&(1<<i)))groups.push([]);});
   const entries=groups.map((who,i)=>({date:'2026-11-18',location:'Пятая',who,locationBatch:i+1})).reverse();
   const run=setup();
   const r=run('(()=>{state.counts={Репин:13,Торопов:11,Осинкин:15,Сурнин:16,Печерских:16,Сабуров:16};state.vacations.Сабуров=[{from:"2026-11-18",to:"2026-12-01"}];state.journal='+JSON.stringify(entries)+';'+(catchUp?'state.catchUp.Торопов={start:"2026-11-17",deadline:"2026-12-16",initialGap:6};':'')+'const plan=JSON.stringify(state.catchUp),before=JSON.stringify(state.journal);document.getElementById("loc3").value="5";distribute();return {who:state.journal[0].who,planUnchanged:plan===JSON.stringify(state.catchUp),historyUnchanged:before===JSON.stringify(state.journal.slice(1))}})()');
   if(!expected)expected=r.who;
   assert.deepEqual(r.who,expected,JSON.stringify({catchUp,mask}));
   assert.equal(r.planUnchanged,true);assert.equal(r.historyUnchanged,true);
  }
 }
});

test('cancelling a separate later click restores the same next-day queue as if it never occurred',()=>{
 function scenario(extra) {
  const run=setup();
  return run('(()=>{todayIso=()=>"2026-11-19";confirm=()=>true;renderStats=()=>{};state.people.forEach(p=>state.counts[p.name]=10);state.manualLoc=[{name:"Репин",location:"Пятая"}];distribute();'+(extra?'state.manualLoc=[{name:"Осинкин",location:"Автозавод"}];distribute();cancelLocationEntry(0);':'')+'const counts={...state.counts};document.getElementById("planDate").value="2026-11-20";document.getElementById("loc3").value="3";distribute();return {counts,who:state.journal[0].who}})()');
 }
 assert.deepEqual(scenario(true),scenario(false));
});
