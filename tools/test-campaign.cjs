const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const context=vm.createContext({console,window:{addEventListener:()=>{}},localStorage:{getItem:()=>null,setItem:()=>{}},assert,trialCount:Number(process.env.DOMINO_CAMPAIGN_TRIALS||1000)});
for(const file of ['puzzles.js','large-puzzles.js'])vm.runInContext(fs.readFileSync(path.join(root,'dist',file),'utf8'),context);
const code=fs.readFileSync(path.join(root,'dist/game.js'),'utf8').split('$("hintbalance").onclick')[0];
vm.runInContext(code,context);
vm.runInContext(`
const trials=trialCount;
let first=Infinity,last=0,min=Infinity,max=-Infinity,sum=0,within=0,transitions=0,rotationChecks=0,minPoint=Infinity,maxPoint=-Infinity;
let uniqueTotal=0,orcaMax=0,areaTotal=0,ideaTotal=0,shortRepeats=0,tenRepeats=0,max16=0;
const levels=Array.from({length:10},()=>0),wordLevels=Array.from({length:10},()=>0);
const grids=PUZZLE_BANK.grids.filter(Boolean);
assert.equal(grids.length,rankedGrids.length);assert.ok(grids.every(r=>r.length===4||r.length===5));
for(const r of grids)for(const w of answers(r)){assert.ok(!BLOCKED_WORDS.has(w));assert.ok(PUZZLE_BANK.clues[w]);}
for(const w of BLOCKED_WORDS)assert.ok(!PUZZLE_BANK.clues[w]);
for(let j=0;j<trials;j++){
 campaign=newCampaign();assert.ok(validCampaign(campaign));
 const seen=new Map(),firstCounts=new Map();
 for(let slot=0;slot<100;slot++)for(const w of gridAnswers.get(campaign.boards[slot])){
  const gap=slot-(seen.get(w)??-100);if(gap<=5)shortRepeats++;if(gap<=10)tenRepeats++;seen.set(w,slot);
  if(slot<16)firstCounts.set(w,(firstCounts.get(w)||0)+1);
 }
 uniqueTotal+=firstCounts.size;areaTotal+=firstCounts.get("AREA")||0;ideaTotal+=firstCounts.get("IDEA")||0;
 orcaMax=Math.max(orcaMax,firstCounts.get("ORCA")||0);max16=Math.max(max16,...firstCounts.values());
 let previous=0,previousWords=0;
 for(let slot=0;slot<100;slot++){
  const id=campaign.boards[slot],g=gridById.get(id),plan=calibratedGrid(slot,id);
  level=Math.floor(slot/10);boardIndex=slot%10;
  assert.equal(g.size,level<5?4:5);assert.equal(plan.actual,100+slot);
  // Word difficulty includes additional letter length as vocabulary complexity.
  const vocab=3*(g.size-4)+g.score/(g.size*2);
  assert.ok(vocab>=previousWords-1e-8);previousWords=vocab;
  levels[level]+=plan.actual;wordLevels[level]+=vocab;
  if(slot){const point=plan.actual-previous;assert.equal(point,1);minPoint=Math.min(minPoint,point);maxPoint=Math.max(maxPoint,point);const delta=100*(plan.actual/previous-1);assert.ok(delta>0);min=Math.min(min,delta);max=Math.max(max,delta);sum+=delta;transitions++;if(delta>=.5&&delta<=1.5)within++}
  else first=Math.min(first,plan.actual);
  if(slot===99)last=Math.max(last,plan.actual);
  previous=plan.actual;
  if(j<100){
   puzzle=drawPuzzle(id);tiles=makeTiles(level,puzzle);
   assert.equal(tiles.filter(t=>t.fixed).length,1);
   assert.equal(tiles.length,Math.floor(g.size*g.size/2));
   const actual=tiles.reduce((acc,t)=>{const delta=(t.rot-t.solution.rot+4)%4;return acc+(delta===2?5:delta===0?0:2)},0);
   assert.equal(actual,plan.rotation);
   assert.ok(validSavedTiles(tiles,tiles));
   for(const t of tiles){if(t.fixed)continue; const {r,c,rot}=t.solution;assert.ok(fits(t,r,c,rot));Object.assign(t,{r,c,rot});}
   assert.ok(statuses().flat().every(v=>v==="correct"));rotationChecks++;
  }
 }
}
const sample=newCampaign();
const old={...sample,difficultyVersion:4,progress:[2,1,0,3,0,0,0,0,0,0],priorSolved:24,level:3,activeBoards:{}};
// Matching safe unfinished boards survive migration; obsolete board sizes do not.
old.activeBoards[0]={level:0,boardIndex:2,puzzleId:sample.boards[2]};
old.activeBoards[3]={level:3,boardIndex:3,puzzleId:sample.boards[53]};
const migrated=newCampaign(old.boards,old.priorSolved,old);
assert.equal(migrated.activeBoards[0].puzzleId,sample.boards[2]);
assert.equal(migrated.activeBoards[3],undefined);
assert.equal(migrated.progress.reduce((s,x)=>s+x,0),6);assert.equal(migrated.priorSolved,24);assert.ok(validCampaign(migrated));
const v5={...sample,difficultyVersion:5,level:1,progress:[10,6,0,0,0,0,0,0,0,0],
 activeBoards:{1:{level:1,boardIndex:6,puzzleId:sample.boards[16],tiles:[{id:99,r:1,c:2}],moves:3,hints:1}},priorSolved:100,discarded:[]};
const upgraded=diversifySavedCampaign(v5);
assert.ok(validCampaign(upgraded));assert.equal(upgraded.level,1);assert.equal(upgraded.priorSolved,100);
assert.deepEqual(upgraded.progress,v5.progress);assert.deepEqual(upgraded.boards.slice(0,17),v5.boards.slice(0,17));
assert.deepEqual(upgraded.activeBoards,v5.activeBoards);
assert.ok(upgraded.boards.slice(17).some((id,i)=>id!==v5.boards[i+17]));
assert.ok(uniqueTotal/trials>=110,"Early boards should average at least 110 unique words out of 128");
assert.ok(areaTotal/trials<=3,"AREA should no longer dominate");
assert.ok(ideaTotal/trials<=3,"IDEA should no longer dominate");
assert.ok(orcaMax<=3,"ORCA should not repeat excessively");
assert.ok(shortRepeats/trials<=3,"Five-board repeats should be rare despite tight difficulty pools");
let available=0;for(let i=0;i<100;i++){let next=replacementGrid(i,sample.boards,[]);if(next!==null){const swapped={...sample,boards:sample.boards.slice()};swapped.boards[i]=next;assert.ok(validCampaign(swapped));available++}}
console.log(JSON.stringify({trials,boards:trials*100,transitions,strictlyIncreasing:transitions,withinHalfToOnePointFive:within,averageStep:sum/transitions,minPoint,maxPoint,minStep:min,maxStep:max,first,last,rotationChecks,grids:grids.length,words:Object.keys(PUZZLE_BANK.clues).length,levels:levels.map(v=>v/(trials*10)),wordLevels:wordLevels.map(v=>v/(trials*10)),availableReplacements:available,averageDistinctFirst16:uniqueTotal/trials,averageAreaFirst16:areaTotal/trials,averageIdeaFirst16:ideaTotal/trials,maxOrcaFirst16:orcaMax,maxAnyWordFirst16:max16,averageRepeatsWithin5:shortRepeats/trials,averageRepeatsWithin10:tenRepeats/trials},null,2));
`,context,{timeout:120000});
