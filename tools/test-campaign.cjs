const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const context=vm.createContext({console,window:{addEventListener:()=>{}},localStorage:{getItem:()=>null,setItem:()=>{}},assert});
for(const file of ['puzzles.js','large-puzzles.js'])vm.runInContext(fs.readFileSync(path.join(root,'dist',file),'utf8'),context);
const code=fs.readFileSync(path.join(root,'dist/game.js'),'utf8').split('$("hintbalance").onclick')[0];
vm.runInContext(code,context);
vm.runInContext(`
const trials=10000;
let first=Infinity,last=0,min=Infinity,max=-Infinity,sum=0,within=0,transitions=0,rotationChecks=0,minPoint=Infinity,maxPoint=-Infinity;
const levels=Array.from({length:10},()=>0),wordLevels=Array.from({length:10},()=>0);
const grids=PUZZLE_BANK.grids.filter(Boolean);
assert.equal(grids.length,rankedGrids.length);assert.ok(grids.every(r=>r.length===4||r.length===5));
for(const r of grids)for(const w of answers(r)){assert.ok(!BLOCKED_WORDS.has(w));assert.ok(PUZZLE_BANK.clues[w]);}
for(const w of BLOCKED_WORDS)assert.ok(!PUZZLE_BANK.clues[w]);
for(let j=0;j<trials;j++){
 campaign=newCampaign();assert.ok(validCampaign(campaign));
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
let available=0;for(let i=0;i<100;i++){let next=replacementGrid(i,sample.boards,[]);if(next!==null){const swapped={...sample,boards:sample.boards.slice()};swapped.boards[i]=next;assert.ok(validCampaign(swapped));available++}}
console.log(JSON.stringify({trials,boards:trials*100,transitions,strictlyIncreasing:transitions,withinHalfToOnePointFive:within,averageStep:sum/transitions,minPoint,maxPoint,minStep:min,maxStep:max,first,last,rotationChecks,grids:grids.length,words:Object.keys(PUZZLE_BANK.clues).length,levels:levels.map(v=>v/(trials*10)),wordLevels:wordLevels.map(v=>v/(trials*10)),availableReplacements:available},null,2));
`,context,{timeout:120000});
