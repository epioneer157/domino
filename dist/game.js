// Difficulty uses progressively more challenging word grids; every board starts with one fixed piece.
const LEVELS=[
 {name:"Warm-up",size:4,fixed:1,pattern:0},
 {name:"Easy",size:4,fixed:1,pattern:1},
 {name:"Getting warmer",size:4,fixed:1,pattern:2},
 {name:"Think twice",size:4,fixed:1,pattern:3},
 {name:"Crossed up",size:4,fixed:1,pattern:4},
 {name:"Challenging",size:5,fixed:1,pattern:0},
 {name:"Advanced",size:5,fixed:1,pattern:1},
 {name:"Expert",size:5,fixed:1,pattern:2},
 {name:"Master",size:5,fixed:1,pattern:3},
 {name:"Domino master",size:5,fixed:1,pattern:4}
];
const BOARDS_PER_LEVEL=10, TOTAL_BOARDS=LEVELS.length*BOARDS_PER_LEVEL;
const boardSize=()=>puzzle?.words.length??LEVELS[level].size;
const patterns=[
[[0,0,0],[0,2,1],[0,3,1],[1,0,0],[2,0,1],[2,1,1],[2,2,0],[3,2,0]],
[[0,0,1],[0,1,1],[0,2,0],[1,2,0],[2,0,0],[2,2,1],[2,3,1],[3,0,0]],
[[0,0,0],[0,2,0],[1,0,1],[1,1,0],[1,3,1],[2,1,0],[3,0,0],[3,2,0]],
[[0,0,1],[0,1,0],[0,3,1],[1,1,1],[1,2,1],[2,0,1],[2,3,1],[3,1,0]],
[[0,0,0],[0,2,1],[0,3,1],[1,0,1],[1,1,1],[2,2,0],[3,0,0],[3,2,0]]
];
const $=id=>document.getElementById(id);
let level=0, puzzle=null, tiles=[], selected=null, history=[], hintState=null, moves=0,hints=0,won=false, drag=null, hoverIndex=null,boardIndex=0,replaying=false;
const clone=()=>JSON.parse(JSON.stringify(tiles));
const HINT_BALANCE_KEY="dominoWordsHintBalanceV1";
const nativeSession=window.dominoWordsSession;
let nativeRevision=-1, nativeRequestId=0, nativePending=new Map(), nativeBusy=false, nativeSpending=false;
const nativeAvailable=!!nativeSession;
function nativeCall(action,extra={}){return new Promise((resolve,reject)=>{const id=++nativeRequestId;nativePending.set(id,{resolve,reject});window.ReactNativeWebView.postMessage(JSON.stringify({id,action,generation:nativeSession.balance.generation,...extra}));});}
function applyNativeBalance(b){if(!b||(!b.cloudGame&&b.revision<nativeRevision))return;nativeRevision=b.revision;hintBalance=b.free+b.paid;updateBalance();}
window.receiveNative=function(msg){if(msg.balance){applyNativeBalance(msg.balance);}const q=nativePending.get(msg.id);if(q){nativePending.delete(msg.id);msg.error?q.reject(Error(msg.message)):q.resolve(msg);}};
function setNativeBusy(b){nativeBusy=b;document.body.style.pointerEvents=b?"none":"";}
let hintBalance=nativeAvailable?nativeSession.balance.free+nativeSession.balance.paid:5;
if(nativeAvailable)nativeRevision=nativeSession.balance.revision;
try{const value=nativeAvailable?null:localStorage.getItem(HINT_BALANCE_KEY);if(value!==null&&Number.isSafeInteger(Number(value))&&Number(value)>=0)hintBalance=Number(value)}catch(e){}
function setHintBalance(n){hintBalance=n;try{localStorage.setItem(HINT_BALANCE_KEY,String(n))}catch(e){}updateBalance()}
function updateBalance(){$("hintcount").textContent=hintBalance;$("hintbalance").setAttribute("aria-label",hintBalance+" hints remaining. Get more hints.");$("hintbalance").classList.toggle("empty",hintBalance===0)}
function spendHint(){if(hintBalance<=0)return false;setHintBalance(hintBalance-1);hints++;return true}
const PACKS=[{count:5,price:"$0.99",name:"Quick boost"},{count:15,price:"$1.99",name:"Puzzle pack"},{count:40,price:"$3.99",name:"Best value"}];
let activePack=1;
let lastStatuses=null,wordCelebrations=new Map(),winTimer=null;
const CELEBRATION_MS=2750, WIN_CELEBRATION_MS=3000;
let winCelebrationStart=null;
function clearFireworks(){$("fireworks").replaceChildren();$("fireworks").classList.remove("active")}
function startFireworks(){
 const layer=$("fireworks");clearFireworks();layer.classList.add("active");
 if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
 const colors=["#ffe7a0","#fff9dc","#e8a7d0","#9cdee5","#f7ca6a"];
 const bursts=[[10,19,0],[86,15,140],[50,44,330],[12,75,560],[91,79,750],[35,13,970],[71,58,1160],[62,86,1360],[16,42,1540],[83,35,1750],[47,65,1960]];
 const fragment=document.createDocumentFragment();
 bursts.forEach(([x,y,delay],j)=>{
  const burst=document.createElement("div");burst.className="firework-burst";
  burst.style.left=x+"%";burst.style.top=y+"%";
  for(let i=0;i<14;i++){
   const spark=document.createElement("i"),angle=(i/14)*Math.PI*2+j*.31,distance=32+Math.random()*34;
   spark.className="firework-spark";
   spark.style.setProperty("--dx",Math.cos(angle)*distance+"px");
   spark.style.setProperty("--dy",Math.sin(angle)*distance+"px");
   spark.style.setProperty("--spark-color",colors[(i+j)%colors.length]);
   spark.style.setProperty("--spark-delay",delay+"ms");
   spark.style.setProperty("--spark-turn",angle+"rad");
   if(i%3===0)spark.classList.add("star-spark");
   burst.append(spark);
  }
  fragment.append(burst);
 });
 layer.append(fragment);
}
function updateCelebrations(ss){
 const now=performance.now();
 for(let d=0;d<2;d++)for(let i=0;i<boardSize();i++){
  const key=d*boardSize()+i;
  if(ss[d][i]!=="correct")wordCelebrations.delete(key);
  else if(lastStatuses&&lastStatuses[d][i]!=="correct")wordCelebrations.set(key,now);
  else if(wordCelebrations.has(key)&&now-wordCelebrations.get(key)>=CELEBRATION_MS)wordCelebrations.delete(key);
 }
 lastStatuses=ss;
}
function celebrateLetter(span,r,c){
 if(winCelebrationStart!==null){
  const elapsed=performance.now()-winCelebrationStart;
  if(elapsed<WIN_CELEBRATION_MS){span.classList.add("word-celebrate","win-celebrate");span.style.setProperty("--celebration-delay",(-elapsed)+"ms")}
  return;
 }
 const start=Math.max(wordCelebrations.get(r)??-Infinity,wordCelebrations.get(boardSize()+c)??-Infinity);
 const elapsed=performance.now()-start;
 if(elapsed>=0&&elapsed<CELEBRATION_MS){span.classList.add("word-celebrate");span.style.setProperty("--celebration-delay",(-elapsed)+"ms")}
}

const CAMPAIGN_KEY="dominoWordsCampaignV1";
function shuffle(list){const out=[...list];for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]]}return out}
// Curated vocabulary familiarity bands, not a measured frequency corpus.
const COMMON_WORDS=new Set(("ABLE ALSO AREA AWAY BABY BACK BAKE BALL BAND BANK BARE BARK BARN BASE BATH BEAN BEAR BEAT BEEF BEEN BELL BELT BEND BEST BIKE BILL BIRD BITE BLUE BOAT BODY BOIL BOLD BOOK BOOT BORN BOSS BOTH BOWL BURN BUSY CAGE CAKE CALL CALM CAME CAMP CARD CARE CART CASE CASH CAST CAVE CELL CENT CHAT CHEF CHIN CHIP CHOP CLAP CLAY CLIP CLUB CLUE COAL COAT CODE COIN COLD COOK COOL COPY CORN COST CRAB CROP CROW CUBE CURE CURL CUTE DARK DART DASH DATE DAWN DAYS DEAD DEAL DEAR DECK DEEP DEER DENT DIAL DICE DIET DIME DINE DIRT DISH DIVE DOCK DOES DOLL DONE DOOR DOSE DOVE DOWN DRAG DRAW DREW DRIP DROP DRUM DUCK DULL DUMP DUSK DUST DUTY EACH EARN EASE EAST EASY ECHO EDGE EDIT EGGS ELSE EVEN EVER EVIL EXAM EXIT EYES FACE FACT FADE FAIL FAIR FAKE FALL FARM FAST FEAR FEED FEEL FEET FELL FELT FILL FILM FIND FINE FIRE FIRM FISH FIST FIVE FLAG FLAP FLAT FLEW FLIP FLOW FOAM FOLD FOOD FOOL FOOT FORK FORM FOUR FREE FROG FROM FUEL FULL FUND FUSE GAME GATE GEAR GIFT GIRL GIVE GLAD GLOW GLUE GOAL GOAT GOES GOLD GOLF GONE GOOD GRAB GRAY GREW GRID GRIN GRIP GROW GUST HAIL HAIR HALF HALL HAND HANG HARD HARE HARM HATE HAVE HEAD HEAL HEAP HEAR HEAT HEEL HELD HELP HERB HERD HERE HERO HIDE HIKE HILL HINT HIRE HOLD HOLE HOME HOOD HOOF HOOK HOOP HOPE HORN HOSE HOST HOUR HUGE HUNG HUNT HURT ICON IDEA INCH INFO INTO IRON ITCH ITEM JAIL JAWS JOBS JOIN JOKE JUMP JUST KEEP KEPT KICK KIDS KIND KING KITE KNEE KNEW KNIT KNOB KNOT KNOW LACE LACK LADY LAKE LAMB LAMP LAND LANE LAST LATE LAWN LAWS LEAD LEAF LEAK LEAN LEAP LEFT LEND LENS LESS LICE LICK LIED LIES LIFE LIFT LIKE LILY LIMB LIME LIMP LINE LINK LION LIST LIVE LOAD LOAF LOAN LOCK LOGO LONE LONG LOOK LOOP LOSE LOSS LOST LOUD LOVE LUCK LUMP LUNG MADE MAIL MAIN MAKE MALE MALL MANY MAPS MARK MASH MASK MASS MATE MATH MAZE MEAL MEAN MEAT MEET MELT MEND MENU MESS MICE MILD MILE MILK MILL MIND MINE MINT MISS MIST MOOD MOON MORE MOSS MOST MOTH MOVE MUCH MUDD MULE MUSH MUST MUTE MYTH NAIL NAME NAVY NEAR NEAT NECK NEED NEST NEWS NEXT NICE NINE NONE NOON NOSE NOTE ONCE ONLY ONTO OPEN OVAL OVEN OVER PACE PACK PAGE PAID PAIL PAIN PAIR PALE PALM PANE PANS PANT PAPA PARK PART PASS PAST PATH PAVE PAWN PEAK PEAR PEAS PECK PEEL PEEP PEER PENS PEST PICK PILE PILL PINE PINK PINT PIPE PITY PLAN PLAY PLOT PLOW PLUG PLUM PLUS POEM POET POKE POLE POND PONY POOL POOR PORT POSE POST POUR PULL PUMP PURE PURR PUSH QUIT QUIZ RACE RAFT RAGE RAGS RAIL RAIN RAKE RAMP RANG RANK RARE RASH RATE READ REAL REAR REEF REEL RENT REST RIBS RICE RICH RIDE RING RIPE RISE RISK ROAD ROAM ROAR ROBE ROCK RODE ROLE ROLL ROOF ROOM ROPE ROSE ROWS RUBY RUDE RUIN RULE RUNS RUSH RUST SACK SAFE SAID SAIL SALE SALT SAME SAND SANE SANG SANK SAVE SAWS SCAN SCAR SEAL SEAM SEAS SEAT SEED SEEK SEEM SEEN SELF SELL SEND SENT SHED SHIN SHIP SHOE SHOP SHOT SHOW SHUT SICK SIDE SIGH SIGN SILK SING SINK SITE SIZE SKID SKIM SKIN SKIP SLAB SLAM SLAP SLED SLID SLIM SLIP SLOT SLOW SLUG SNAP SNIP SNOW SOAK SOAP SOAR SOCK SODA SOFA SOFT SOIL SOLD SOLE SOME SONG SOON SORE SORT SOUL SOUP SOUR SPIN SPIT SPOT STAR STAY STEM STEP STEW STIR STOP SUCH SUIT SUNG SUNK SURE SWAM SWAN SWAP SWIM TABS TACO TAGS TAIL TAKE TALE TALK TALL TAME TANK TAPE TASK TAXI TEAM TEAR TEAS TEEN TELL TEND TENT TERM TEST TEXT THAN THAT THEM THEN THEY THIN THIS THUS TICK TIDE TIDY TIED TIES TILE TILL TILT TIME TINY TIPS TIRE TOAD TOLD TOLL TONE TOOK TOOL TORE TORN TOSS TOTE TOUR TOWN TRAP TRAY TREE TRIM TRIP TRUE TUBE TUCK TUNA TUNE TURN TWIN TYPE UNDO UNIT UPON URGE USED USER USES VARY VASE VAST VEIL VEIN VENT VERY VEST VIEW VINE VISA VOID VOTE WADE WAGE WAIL WAIT WAKE WALK WALL WAND WANT WARD WARM WARN WASH WASP WAVE WAVY WAYS WEAK WEAR WEED WEEK WEEP WELL WENT WERE WEST WHAT WHEN WHIP WIDE WIFE WILD WILL WIND WINE WING WINK WIPE WIRE WISE WISH WOKE WOLF WOOD WOOF WOOL WORD WORE WORK WORM WORN WRAP YARD YARN YAWN YEAR YELL YELP YOUR ZERO ZONE ZOOM").split(" "));
const HARD_WORDS=new Set(("ACRE ACRE ACID BEAD BULK CANE CAPE CLAN COLT COPE CORD CORE DAME DAMP DEAN DELI DILL DUAL DUNE EELS EMIT ENVY EPIC FANG FAWN FERN FEUD FLEA FLED FOLK FORE FORT FOWL GALE GAPE GAZE GENE GERM GILL GNAT GONG GOWN GRAM GRIM GRIT GULF HACK HALO HALT HARP HAUL HAWK HAZE HELM HISS HIVE HOAX HOWL HULL HUMP HUSH HYMN IDLE IRIS ISLE JADE JEST JOLT JURY KALE KEEN KELP KILN LADS LAUD LAVA LARD LARK LASH LENT LINT LOBE LOFT LOOM LOOT LORD LORE LULL LURE LUSH MACE MALT MANE MARE MAST MEEK MELD MEMO MERE MESH MIME MINK MIRE MITE MITT MOAN MOAT MOCK MODE MOLD MOLE MOLT MONK MOOT MOPE MUCK MUSE NEON NEWT NODE NORM NOUN NOVA NUMB OATH OBEY OBOE ODOR OGRE OMEN OMIT OOZE OPAL ORCA PACT PANG PARE PEAL PEAT PELT PERK PIER PIKE PLEA PLOD PLOY POLO PORE POSH POUT PREY PROD PROP PUCK PUFF PULP PUMA PUNK PUNT QUAD RANT RASP RAVE RAYS REAP REED REEK REIN RELY RIFE RIFT RIND RIOT RITE ROOK ROSY ROTE ROUT RUMP RUNE RUNG RUNT RUSE SAGE SAKE SCAB SCAM SEAR SECT SEEP SIFT SILL SILO SILT SIRE SLAT SLAW SLOB SLOG SLOP SMUG SNAG SNOB SNUB SNUG SOOT SPAR SPAT SPED SPEW SPUD SPUN SPUR STAB STAG STAT STOW STUB STUD STUN SULK SUMO TACK TACT TAUT TEAK TEAL TECH TEEM TERN THAW THUD TIER TINE TINT TOFU TOIL TOMB TOME TRAM TREK TRIO TROT TUFT TURF TUSK TUTU TWIG TYPO UNTO VAIN VALE VANE VEAL VEER VERB VETO VIAL VIBE VILE VOLE VOLT VOWS WANE WARP WART WATT WEAN WELD WEPT WHET WHEY WHIM WICK WILT WISP WITS WOMB WOVE WREN WRIT YOKE YOLK ZEAL ZEST ZINC").split(" "));
const EXPERT_WORDS=new Set(("GALE GNAT HULL HELM HYMN ISLE KELP KILN LAUD LARD LARK LOBE LOOM LORE LUTE MACE MALT MELD MIRE MOLT MOOT OBOE OMEN OPAL ORCA PEAL PEAT PELT PIER PIKE PLOD PLOY PORE PULP QUAD RASP REAP REEK REIN RIFE RIFT RIND RITE ROOK ROTE ROUT RUNE RUSE SEAR SECT SILO SILT SIRE SLAT SLAW SLOG SNUB SOOT SPAR SPEW SPUD SPUR STAG STOW TAUT TEAK TEAL TEEM TERN TINE TOIL TOME TRAM TUFT TUSK UNTO VALE VANE VEAL VEER VIAL VOLE WANE WEAN WHET WHEY WICK WISP WOVE WREN WRIT ZEAL ZINC").split(" "));
const LARGE_EASY_WORDS=new Set(("ACTOR ADDER ALERT ALLOT ALTER AMEND ANGER ANIME AROMA AROSE ASSET AWAIT AWFUL BASTE BATON BLISS BUILD BUILT CHART CHOMP CRATE CREEK CRIME DRONE EAGLE EARLY EATER EDICT ELDER ELECT EMBER EMCEE ENACT ENEMY ENTER ENTRY ERODE ETHIC EVADE EVICT FAVOR FEVER FLAME FLARE FLOUR FRAME FROST GENES GLOVE GNOME GRANT GRAVE HERON HONOR HOPED IDEAL INERT INTEL INTRO IRATE KARMA KNEAD LEARN LEECH LEVER LINED LINER LITHE MAKER MANIA MAUVE MEDIC MELEE MOCHA MODEL MODEM MOVED MOVER NEEDY NERVE NEWSY NICHE OCEAN OCTET OLIVE OMEGA OPERA OPTIC ORDER ORGAN PANDA PANIC PENCE PINTO PLANT PLEAT REACH REACT RELAY RELIC REMIT RENAL REPEL RESIN RIDER RINSE RIVAL RODEO ROWAN SALVE SCARE SCARY SHALE SLEEK SLEET SNARK SPICE STAKE STALE STARE STEAL TANKA TATER TIRED TONER TONNE TREAT UNITE UNITY UPPED USAGE VERGE WHALE WHERE WHINE YIELD ACCEDE AVENGE AVENUE AVERSE BAGGIE BARBER BARTER BATTLE BEAKER BEATER BIGGIE BITMAP BLIGHT BLITHE BRIDAL BUSING CAPPER CASTLE CATTLE CODDLE COOLER COOPER COPPER COSTAR CREDIT CURDLE DABBLE DANDER DANGER DANGLE DEEPEN DENIED DENIER DEPEND DETEST EAGLET EARNED EARNER ELATED ENGAGE ENROBE ERRATA ESCAPE ESTATE ETHICS EXCITE FIBBED FORGER FORMAL FORMED FORMER GAMBLE GARBLE GARNET GARRET GLOBAL GRADER GRATER HEALER HEATER HIPPER HOPPER INLINE ITALIC JABBED LATENT LATTER LIPPED LITTLE LOAFER LOANER LOGGER LOPPED MARBLE MASCOT MENTAL MERMAN MUSING NETTED NORMAL NUMBAT ONLINE ORIOLE PAROLE PATENT PIERCE PIGLET PLIGHT PLUNGE PLURAL PRANCE PRIVET RAGING RASTER RATING REELER RELENT REMOTE RENTAL REPUTE RIBBED ROBBED ROTATE SCALED SELECT SOCCER SOMBER SORTER SUPPER TALENT TANGLE TARTAN TARTAR TATTLE TEAPOT TENURE THWART TINGLE TOTTER TRANCE TRIVET UPRISE UTMOST HATER TUNER CHIME ALIGN CHIVE GRUMP NAVEL ADULT LARGE SOLAR ULCER AMPLE BOAST NASTY TERRY FLORA LIVEN RATED RHINO SOLID LONER LOSER PLUMP PRESS TRESS MATTE PLEAS STAMP YIKES ROSTER TIPPED TOPPED TAVERN BATHER BATTER TACKLE ENRAGE LENTIL ASTUTE LEAPER REAPER SIESTA TOSSUP LETTER SLIGHT TASSEL ENCASE REDACT HELMET LAMENT SLEEVE CEMENT IMPEND INTERN RAPPER SCONE SCONCE TENDED APIECE LENDER OCTANE PESTER POSTAL STABLE TABBED ALUMNI RESIST SAILOR SPREAD DRESS PLEAD EMOTE FIRST MINER STEED FILET FEVER CEASE FACET TEARY TINGE HENNA STAIR OUNCE SHEEN STUNT TOUCH ADIOS PATIO ROOST SUPER ANISE REFER SHINE RADIO SCOOT ASIDE BRAND CRESS RIGOR RISER CHESS HEATH SHRED INNER STEER EERIE ELITE FALSE MANOR STORY LAGER CALLA CLEAN ELATE SALLY AZURE ERASE HALAL PHASE RAZOR ALONE ARENA STRUM TRAIL UNION FAUNA LATTE TENET UNSET WIDEN ASTER LEERY SHAPE TAUPE UPPED WHALE FORGE LEFTY SHONE TEENY WHERE BOARD BUTTE DRYER RANGE AGAIN LOLLY METAL RAINY UNTIL ALOHA CHUNK HASTY MUNCH NOVEL CLUNG HARDY MADAM LEMUR DRIVE HAVOC REGAL SLEPT ABIDE LOTUS SMALL TABOO INEPT MOLAR CANON DINGO MACAW MIDST SCORE TENOR ARGUE BALSA LLAMA RUMOR AVAIL AREAL BITTY MOTEL SAMBA OUTDO SHARE ULTRA").split(" "));
function wordDifficulty(word){return word.length>4?(LARGE_EASY_WORDS.has(word)?1:4):EXPERT_WORDS.has(word)?5:HARD_WORDS.has(word)?3:COMMON_WORDS.has(word)?0:1}
function gridDifficulty(rows){
 const columns=Array.from({length:rows.length},(_,c)=>rows.map(w=>w[c]).join(""));
 return [...rows,...columns].reduce((sum,w)=>sum+wordDifficulty(w),0);
}
// The score is an estimate of puzzle effort, not a measured playing time.
// Vocabulary contributes real clue difficulty; geometry contributes board size;
// orientation contributes a cost of two for a quarter turn and five for a reversal (including reversed letter order).
const CAMPAIGN_VERSION=6;
const BLOCKED_WORDS=new Set("BEAVER BLOW BONE BUSH COME ERECT JOCKO LAID ORAL PORK RACK REAM ROOT SLIT TART BENT".split(" "));
function answers(rows){return [...rows,...rows.map((_,c)=>rows.map(w=>w[c]).join(""))]}
const rankedGrids=PUZZLE_BANK.grids.flatMap((rows,id)=>rows&&LEVELS.some(l=>l.size===rows.length)&&answers(rows).every(w=>!BLOCKED_WORDS.has(w))?[{id,size:rows.length,score:gridDifficulty(rows)}]:[]).sort((a,b)=>a.score-b.score||a.id-b.id);
const gridById=new Map(rankedGrids.map(g=>[g.id,g]));
const gridAnswers=new Map(rankedGrids.map(g=>[g.id,answers(PUZZLE_BANK.grids[g.id])]));
const scoreBuckets=new Map();
for(const g of rankedGrids){
 const key=g.size+":"+g.score;
 if(!scoreBuckets.has(key))scoreBuckets.set(key,[]);
 scoreBuckets.get(key).push(g.id);
}
const targetDifficulty=slot=>100+slot;
const movableCount=n=>Math.floor(n*n/2)-1;
function baseDifficulty(size,score){return 96+(size*size-16)+2*score}
const ORIENTATION_PLANS=new Map([4,5].map(n=>{
 const costs=new Map();
 for(let half=0;half<=movableCount(n);half++)for(let quarter=0;quarter<=movableCount(n)-half;quarter++){
  const cost=half*5+quarter*2;
  if(!costs.has(cost))costs.set(cost,[]);
  costs.get(cost).push({half,quarter});
 }
 return [n,costs];
}));
function orientationPlans(n,cost){return ORIENTATION_PLANS.get(n)?.get(cost)||[]}
function calibrationFor(size,score,slot){
 const target=targetDifficulty(slot),base=baseDifficulty(size,score);
 const lo=slot===0?target-.5:(targetDifficulty(slot-1)+target)/2;
 const hi=(target+targetDifficulty(slot+1))/2;
 let best=null;
 for(const rotation of ORIENTATION_PLANS.get(size).keys()){
  const actual=base+rotation;
  if(actual<lo||actual>=hi)continue;
  const error=Math.abs(actual-target);
  if(!best||error<best.error)best={size,score,rotation,actual,error};
 }
 return best;
}
// Choose a sequence of increasing vocabulary bands with sufficient distinct
// grids, minimizing the deviation from the linear target of 1% of the starting difficulty per board. A score band can repeat
// when vocabulary ties; rotations then provide finer-grained progression.
function calibrateSection(size,start,count){
 const bands=Array.from(new Set(rankedGrids.filter(g=>g.size===size).map(g=>g.score)));
 const buckets=bands.map(score=>rankedGrids.filter(g=>g.size===size&&g.score===score).map(g=>g.id));
 let dp=Array(count+1).fill(null);dp[0]={error:0,slots:[]};
 for(let b=0;b<bands.length;b++){
  let next=dp.slice();
  for(let i=0;i<count;i++)if(dp[i]){
   let error=dp[i].error,slots=dp[i].slots.slice();
   for(let k=1;k<=buckets[b].length&&i+k<=count;k++){
    const plan=calibrationFor(size,bands[b],start+i+k-1);if(!plan)break;
    // Favor bands with spare layouts; start with common words and only
    // a small number of rotations so the opening board remains approachable.
    if(start+i+k-1===0&&(plan.score!==0||plan.rotation>10))break;
    error+=plan.error+.01*k/buckets[b].length+(start+i+k-1===0?plan.rotation*.1:0);slots=slots.concat({...plan,ids:buckets[b]});
    if(!next[i+k]||error<next[i+k].error)next[i+k]={error,slots};
   }
  }
  dp=next;
 }
 if(!dp[count])throw new Error("Not enough calibrated safe grids for "+size+"x"+size);
 return dp[count].slots;
}
const CALIBRATION=[...calibrateSection(4,0,50),...calibrateSection(5,50,50)];
// Favor fresh words over merely fresh layouts. The five-board cooldown
// is prioritized; a softer ten-board cooldown and frequency penalty spread
// answers across the whole campaign. A finite bank can require a fallback.
function wordUsage(){
 const last=new Map(),counts=new Map();
 return {last,counts,record(id,slot){for(const w of gridAnswers.get(id)||[]){last.set(w,slot);counts.set(w,(counts.get(w)||0)+1)}}};
}
function repeatPenalty(gap){return gap<=5?(6-gap)*1000:gap<=10?(11-gap)*12:0}
function diversityPenalty(id,slot,usage){
 let penalty=0;
 for(const w of gridAnswers.get(id)){
  const gap=slot-(usage.last.get(w)??-100);
  penalty+=repeatPenalty(gap)+(usage.counts.get(w)||0)*2;
 }
 return penalty;
}
function bestGrid(ids,score){
 let best=Infinity,choices=[];
 for(const id of ids){const n=score(id);if(n<best){best=n;choices=[id]}else if(n===best)choices.push(id);}
 return choices.length?choices[Math.floor(Math.random()*choices.length)]:null;
}
function chooseGrid(slot,used,avoid=[],usage=wordUsage(),pool=CALIBRATION[slot].ids){
 const excluded=avoid instanceof Set?avoid:new Set(avoid);
 return bestGrid(pool.filter(id=>!used.has(id)),id=>diversityPenalty(id,slot,usage)+(excluded.has(id)?1:0));
}
function newCampaign(previous=[],priorSolved=0,old=null){
 const boards=Array(TOTAL_BOARDS).fill(null),used=new Set(),activeBoards={};
 // Preserve matching unfinished boards when migrating earlier save formats.
 if(old?.activeBoards)for(const [key,a] of Object.entries(old.activeBoards)){
  if(!a||typeof a!=="object")continue;
  const l=Number(key),i=l*BOARDS_PER_LEVEL+a.boardIndex;
  if(l>=0&&l<LEVELS.length&&Number.isInteger(a.boardIndex)&&a.boardIndex>=0&&a.boardIndex<10&&CALIBRATION[i]?.ids.includes(a.puzzleId)&&!used.has(a.puzzleId)){
   boards[i]=a.puzzleId;used.add(a.puzzleId);activeBoards[l]=a;
  }
 }
 const previousTail=!old&&priorSolved>0?previous.slice(0,TOTAL_BOARDS).slice(-10):[];
 const usage=wordUsage();previousTail.forEach((id,i)=>usage.record(id,i-previousTail.length));
 const avoid=new Set(previous);
 for(let slot=0;slot<TOTAL_BOARDS;slot++){
  if(boards[slot]===null){
   const id=chooseGrid(slot,used,avoid,usage);if(id===null)throw new Error("No safe puzzle for slot "+slot);
   boards[slot]=id;used.add(id);
  }
  usage.record(boards[slot],slot);
 }
 return {boards,progress:old?.progress??LEVELS.map(()=>0),level:old?.level??0,discarded:[],priorSolved,difficultyVersion:CAMPAIGN_VERSION,active:null,activeBoards,previousTail};
}
function validProgress(c){
 return c&&Array.isArray(c.progress)&&c.progress.length===LEVELS.length&&c.progress.every(n=>Number.isInteger(n)&&n>=0&&n<=BOARDS_PER_LEVEL)&&Number.isInteger(c.level)&&c.level>=0&&c.level<LEVELS.length;
}
function calibratedGrid(slot,id){
 const g=gridById.get(id);
 return g&&g.size===CALIBRATION[slot]?.size?calibrationFor(g.size,g.score,slot):null;
}
function validLayout(c){
 return validProgress(c)&&Array.isArray(c.boards)&&c.boards.length===TOTAL_BOARDS&&new Set(c.boards).size===TOTAL_BOARDS&&c.boards.every((id,i)=>{
  const g=gridById.get(id),previous=gridById.get(c.boards[i-1]);
  return calibratedGrid(i,id)&&(!previous||previous.size!==g.size||previous.score<=g.score);
 });
}
function validCampaign(c){return c?.difficultyVersion===CAMPAIGN_VERSION&&validLayout(c)}
// Version 5 saved campaigns already have calibrated layouts. Keep every
// completed slot, the currently visible board and any saved active board
// exactly; choose only future boards from their original vocabulary bands.
function diversifySavedCampaign(old){
 const boards=old.boards.slice(),locked=new Set(),used=new Set(),usage=wordUsage();
 for(let slot=0;slot<TOTAL_BOARDS;slot++){
  const l=Math.floor(slot/BOARDS_PER_LEVEL),b=slot%BOARDS_PER_LEVEL;
  const a=old.activeBoards?.[l]??(old.active?.level===l?old.active:null);
  if(b<old.progress[l]||(l===old.level&&b===old.progress[l])||a?.boardIndex===b){
   locked.add(slot);used.add(boards[slot]);
  }
 }
 const avoid=new Set([...old.boards,...(old.discarded||[])]);
 const previousTail=Array.isArray(old.previousTail)?old.previousTail.filter(id=>gridById.has(id)).slice(-10):[];
 previousTail.forEach((id,i)=>usage.record(id,i-previousTail.length));
 for(let slot=0;slot<TOTAL_BOARDS;slot++){
  if(!locked.has(slot)){
   const g=gridById.get(old.boards[slot]);
   const id=chooseGrid(slot,used,avoid,usage,scoreBuckets.get(g.size+":"+g.score));
   if(id===null)throw new Error("No safe replacement for slot "+slot);
   boards[slot]=id;used.add(id);
  }
  usage.record(boards[slot],slot);
 }
 return {...old,boards,difficultyVersion:CAMPAIGN_VERSION,previousTail};
}
function neighborhoodPenalty(id,slot,boards,previousTail=[],discarded=[]){
 const words=new Set(gridAnswers.get(id));let penalty=0;
 for(let i=0;i<boards.length;i++){
  if(i===slot)continue;
  const overlap=(gridAnswers.get(boards[i])||[]).filter(w=>words.has(w)).length;
  penalty+=overlap*(repeatPenalty(Math.abs(i-slot))+2);
 }
 for(let i=0;i<previousTail.length;i++){
  const overlap=(gridAnswers.get(previousTail[i])||[]).filter(w=>words.has(w)).length;
  penalty+=overlap*repeatPenalty(slot+previousTail.length-i);
 }
 for(const previous of discarded.slice(-5))penalty+=(gridAnswers.get(previous)||[]).filter(w=>words.has(w)).length*50;
 return penalty;
}
function replacementGrid(slot,boards,discarded,previousTail=[]){
 const used=new Set(boards),prev=gridById.get(boards[slot-1]),next=gridById.get(boards[slot+1]),size=CALIBRATION[slot].size;
 const valid=rankedGrids.filter(g=>g.size===size&&!used.has(g.id)&&(!prev||prev.size!==size||g.score>=prev.score)&&(!next||next.size!==size||g.score<=next.score)&&calibratedGrid(slot,g.id));
 const fresh=valid.filter(g=>!discarded.includes(g.id)),choices=fresh.length?fresh:valid;
 return bestGrid(choices.map(g=>g.id),id=>neighborhoodPenalty(id,slot,boards,previousTail,[...discarded,boards[slot]]));
}
let campaign,bootstrapping=true;
try{campaign=JSON.parse((nativeAvailable?nativeSession.game:localStorage.getItem(CAMPAIGN_KEY))||"null")}catch(e){}
if(campaign?.difficultyVersion===5&&validLayout(campaign)){campaign=diversifySavedCampaign(campaign);}
if(!validCampaign(campaign)){
 const old=validProgress(campaign)?campaign:null;
 if(old?.active&&!old.activeBoards?.[old.active.level])old.activeBoards={...old.activeBoards,[old.active.level]:old.active};
 campaign=newCampaign(old?.boards??[],Number.isSafeInteger(old?.priorSolved)&&old.priorSolved>=0?old.priorSolved:0,old);
}
if(!Array.isArray(campaign.discarded))campaign.discarded=[];
if(!Number.isSafeInteger(campaign.priorSolved)||campaign.priorSolved<0)campaign.priorSolved=0;
if(!campaign.activeBoards||typeof campaign.activeBoards!=="object"||Array.isArray(campaign.activeBoards))campaign.activeBoards={};
if(campaign.active&&!campaign.activeBoards[campaign.active.level])campaign.activeBoards[campaign.active.level]=campaign.active;
function saveCampaign(){if(nativeAvailable){if(!nativeSpending){window.ReactNativeWebView.postMessage(JSON.stringify({action:"save",game:JSON.stringify(campaign),bootstrap:bootstrapping,generation:nativeSession.balance.generation}));}return}try{localStorage.setItem(CAMPAIGN_KEY,JSON.stringify(campaign))}catch(e){}}
function confirmStartOver(){
 if(nativeBusy||winTimer!==null)return;
 showModal('<h2 id="modal-title">Start over?</h2><p class="restart-warning">This cannot be undone.</p><p>All solved boards, levels and your current puzzle will be erased from this device and your iCloud save. Your remaining hints will stay.</p><label for="restart-confirm">Type <strong>restart</strong> to confirm.</label><input id="restart-confirm" class="restart-input" type="text" autocapitalize="none" autocomplete="off" spellcheck="false"><button class="primary restart-danger" id="restart-go" disabled>Start Over</button><button class="secondary" id="restart-cancel">Cancel</button>');
 const input=$("restart-confirm"),go=$("restart-go");
 input.addEventListener("input",()=>{go.disabled=input.value!=="restart"});
 go.onclick=()=>{if(input.value!=="restart")return;campaign=newCampaign();loadLevel(0);message("A new game has started.")};
 $("restart-cancel").onclick=closeModal;
 input.focus();
}
function totalSolved(){return campaign.progress.reduce((sum,n)=>sum+n,0)}
function lifetimeSolved(){return campaign.priorSolved+totalSolved()}
function drawPuzzle(id){
 const words=PUZZLE_BANK.grids[id].slice();
 const down=Array.from({length:words.length},(_,c)=>words.map(w=>w[c]).join(""));
 return {id,words,down,single:words.length===5?{r:2,c:2,l:words[2][2]}:null,clues:words.map(w=>PUZZLE_BANK.clues[w]),downClues:down.map(w=>PUZZLE_BANK.clues[w])};
}
function makeTiles(l,boardPuzzle){
 const data=LEVELS[l],n=boardPuzzle.words.length;
 let pattern;
 if(n===4)pattern=patterns[(data.pattern+boardPuzzle.id)%patterns.length];
 else if(n===5){
  pattern=[[0,0,0],[0,2,0],[0,4,1],[1,0,0],[1,2,0],[2,0,0],[2,3,0],[3,0,0],[3,2,0],[3,4,1],[4,0,0],[4,2,0]];
 }
 const slot=l*BOARDS_PER_LEVEL+boardIndex,calibration=calibratedGrid(slot,boardPuzzle.id);
 const plans=orientationPlans(n,calibration.rotation),plan=plans[Math.floor(Math.random()*plans.length)];
 const order=shuffle(pattern.map((_,i)=>i).filter(i=>i>=data.fixed));
 const half=new Set(order.slice(0,plan.half)),quarter=new Set(order.slice(plan.half,plan.half+plan.quarter));
 const tiles=pattern.map(([r,c,v],i)=>({id:i,letters:[boardPuzzle.words[r][c],boardPuzzle.words[r+v][c+(1-v)]],solution:{r,c,rot:v},r:i<data.fixed?r:null,c:i<data.fixed?c:null,rot:(v+(half.has(i)?2:quarter.has(i)?(Math.random()<.5?1:3):0))%4,fixed:i<data.fixed}));
 return shuffle(tiles);
}
function validSavedTiles(saved,expected){
 if(!Array.isArray(saved)||saved.length!==expected.length||new Set(saved.map(t=>t?.id)).size!==expected.length)return false;
 const n=boardSize(),occupied=new Set();if(puzzle.single)occupied.add(puzzle.single.r*n+puzzle.single.c);
 for(const t of saved){
  const e=expected.find(x=>x.id===t?.id);
  if(!e||t.fixed!==e.fixed||!Array.isArray(t.letters)||t.letters.join("")!==e.letters.join("")||!t.solution||t.solution.r!==e.solution.r||t.solution.c!==e.solution.c||t.solution.rot!==e.solution.rot||!Number.isInteger(t.rot)||t.rot<0||t.rot>3)return false;
  if(t.fixed&&(t.r!==e.r||t.c!==e.c||t.rot!==e.rot))return false;
  if(t.r===null&&t.c===null)continue;
  if(!Number.isInteger(t.r)||!Number.isInteger(t.c))return false;
  for(const cell of cellsFor(t)){const key=cell.r*n+cell.c;if(cell.r<0||cell.r>=n||cell.c<0||cell.c>=n||occupied.has(key))return false;occupied.add(key)}
 }
 return true;
}
function saveBoard(){
 if(won){campaign.active=null;delete campaign.activeBoards[level]}else if(puzzle){
  campaign.active={level,boardIndex,puzzleId:puzzle.id,tiles:clone(),selected,history:history.slice(-100),hintState,moves,hints};
  campaign.activeBoards[level]=campaign.active;
 }
 saveCampaign();
}
function restoreBoard(){
 const a=campaign.activeBoards[level];
 if(!a||a.level!==level||a.boardIndex!==boardIndex||a.puzzleId!==puzzle.id||!validSavedTiles(a.tiles,tiles))return false;
 const expected=tiles;tiles=a.tiles;
 selected=tiles.some(t=>t.id===a.selected&&!t.fixed)?a.selected:null;
 history=Array.isArray(a.history)?a.history.filter(h=>h&&validSavedTiles(h.tiles,expected)&&Number.isInteger(h.moves)&&h.moves>=0).slice(-100):[];
 moves=Number.isInteger(a.moves)&&a.moves>=0?a.moves:0;
 hints=Number.isInteger(a.hints)&&a.hints>=0?a.hints:0;
 hintState=selected!==null&&Array.isArray(a.hintState)&&a.hintState.length===2&&a.hintState.every(p=>Number.isInteger(p.r)&&p.r>=0&&p.r<boardSize()&&Number.isInteger(p.c)&&p.c>=0&&p.c<boardSize())?a.hintState:null;
 return tiles.some(t=>!t.fixed&&t.r!==null)||moves>0||hints>0;
}
function loadLevel(i,replayIndex=campaign.activeBoards[i]?.boardIndex??0){
 clearTimeout(winTimer);winTimer=null;winCelebrationStart=null;clearFireworks();lastStatuses=null;wordCelebrations.clear();
 level=i;campaign.level=i;replaying=campaign.progress[i]===BOARDS_PER_LEVEL;
 boardIndex=replaying?Math.max(0,Math.min(BOARDS_PER_LEVEL-1,replayIndex)):campaign.progress[i];
 puzzle=drawPuzzle(campaign.boards[i*BOARDS_PER_LEVEL+boardIndex]);tiles=makeTiles(i,puzzle);
 history=[];selected=null;hintState=null;moves=0;hints=0;won=false;const resumed=restoreBoard();closeModal();render();message(resumed?"Welcome back! Your board was restored.":"Tap to rotate. Drag to place a domino.");
 if(statuses().flat().every(v=>v==="correct"))finish();
}
function newPuzzle(){
 if(!replaying&&!won){
  const slot=level*BOARDS_PER_LEVEL+boardIndex,id=replacementGrid(slot,campaign.boards,campaign.discarded,campaign.previousTail);
  let reshuffled=false;
  if(id!==null){
   campaign.discarded.push(campaign.boards[slot]);campaign.boards[slot]=id;
  }else{
   // When the spare pool for this score is exhausted, an unplayed puzzle
   // of equivalent difficulty can be exchanged without repeating a grid.
   const oldId=campaign.boards[slot],oldScore=gridById.get(oldId).score,size=boardSize();
   const candidates=campaign.boards.map((other,i)=>({other,i})).filter(({other,i})=>{
    const l=Math.floor(i/BOARDS_PER_LEVEL),b=i%BOARDS_PER_LEVEL,g=gridById.get(other);
    return i!==slot&&b>=campaign.progress[l]&&campaign.activeBoards[l]?.puzzleId!==other&&g.size===size&&g.score===oldScore;
   });
   if(candidates.length){
    const chosen=bestGrid(candidates.map(x=>x.i),i=>{
     const swapped=campaign.boards.slice();swapped[slot]=campaign.boards[i];swapped[i]=oldId;
     return neighborhoodPenalty(swapped[slot],slot,swapped,campaign.previousTail,[oldId])+neighborhoodPenalty(oldId,i,swapped,campaign.previousTail);
    });
    const {other,i}=candidates.find(x=>x.i===chosen);
    campaign.boards[slot]=other;campaign.boards[i]=oldId;
   }else reshuffled=true;
  }
  campaign.active=null;delete campaign.activeBoards[level];
  loadLevel(level);
  if(reshuffled)message("All alternate puzzles at this difficulty are in your campaign. Dominoes reshuffled.");
 }else if(won)advanceBoard();
 else loadLevel(level,boardIndex);
}
function nextUnfinishedLevel(){
 return campaign.progress.findIndex(n=>n<BOARDS_PER_LEVEL);
}
function advanceBoard(){
 if(replaying){
  if(boardIndex<BOARDS_PER_LEVEL-1){loadLevel(level,boardIndex+1);return}
  const next=nextUnfinishedLevel();if(next>=0){loadLevel(next);return}
  campaign=newCampaign([...campaign.boards,...campaign.discarded],lifetimeSolved());loadLevel(0);return;
 }
 if(campaign.progress[level]<BOARDS_PER_LEVEL){loadLevel(level);return}
 const next=nextUnfinishedLevel();
 if(next>=0){loadLevel(next);return}
 campaign=newCampaign([...campaign.boards,...campaign.discarded],lifetimeSolved());loadLevel(0);
}
function nextLabel(){
 if(replaying&&boardIndex<BOARDS_PER_LEVEL-1)return "Next replay board";
 if(!replaying&&campaign.progress[level]<BOARDS_PER_LEVEL)return "Next board";
 const next=nextUnfinishedLevel();
 return next>=0?"Level "+(next+1):"Start a new 100-board set";
}
function updateProgress(){
 $("leveltitle").textContent="Level "+(level+1)
 const progress=$("board-progress"),count=campaign.progress[level];
 if(progress.children.length!==BOARDS_PER_LEVEL){progress.replaceChildren(...Array.from({length:BOARDS_PER_LEVEL},()=>{const dot=document.createElement("span");dot.className="board-dot";dot.setAttribute("aria-hidden","true");return dot}))}
 Array.from(progress.children).forEach((dot,i)=>dot.classList.toggle("filled",i<count));
 progress.setAttribute("aria-valuenow",String(count));
 progress.setAttribute("aria-valuetext",count+" of "+BOARDS_PER_LEVEL+" boards completed");
 progress.title=count+" of "+BOARDS_PER_LEVEL+" boards completed";
 $("total-progress").textContent=lifetimeSolved()+" board"+(lifetimeSolved()===1?"":"s")+" solved";
}
function cellsFor(t,r=t.r,c=t.c,rot=t.rot){return [{r,c,l:t.letters[rot>=2?1:0]},{r:r+rot%2,c:c+(1-rot%2),l:t.letters[rot>=2?0:1]}]}
function getBoard(except=null){const n=boardSize(),board=Array.from({length:n},()=>Array(n).fill(null));if(puzzle.single)board[puzzle.single.r][puzzle.single.c]=puzzle.single.l;tiles.forEach(t=>{if(t.r===null||t.id===except)return;cellsFor(t).forEach(p=>{board[p.r][p.c]=p.l})});return board}
function fits(t,r,c,rot=t.rot){const b=getBoard(t.id);return cellsFor(t,r,c,rot).every(p=>p.r>=0&&p.r<boardSize()&&p.c>=0&&p.c<boardSize()&&!b[p.r][p.c])}
function statuses(){const board=getBoard(), target=puzzle.words;return [0,1].map(d=>Array.from({length:boardSize()},(_,i)=>{const line=Array.from({length:boardSize()},(_,j)=>d?board[j][i]:board[i][j]);return line.some(x=>!x)?"empty":line.join("")===(d?puzzle.down[i]:target[i])?"correct":"incorrect"}))}
function message(s,type=""){$("notice").textContent=s;$("notice").className="notice "+type}
function snapshot(){history.push({tiles:clone(),selected,moves});moves++}
function rotate(id=selected){
 if(id===null||won)return;const t=tiles.find(t=>t.id===id);if(!t||t.fixed)return;
 const onBoard=t.r!==null;let flipped=false;let next=(t.rot+1)%4;
 if(onBoard){
  // Prefer rotating around the starting square, then try the adjoining square as a pivot.
  const oldCells=cellsFor(t), dr=next%2, dc=1-dr;
  const candidates=[[t.r,t.c],[t.r-dr,t.c-dc],[oldCells[1].r,oldCells[1].c],[oldCells[1].r-dr,oldCells[1].c-dc]];
  let target=candidates.find(([r,c])=>fits(t,r,c,next));
  // In a crowded board, a 180-degree flip still lets the letters exchange positions.
  if(!target){next=(t.rot+2)%4;target=[t.r,t.c];flipped=true}
  snapshot();[t.r,t.c]=target;selected=null;
 }else selected=id;
 t.rot=next;hintState=null;render();
 const el=document.querySelector((onBoard?".board":".rack")+' .domino[data-tile="'+id+'"]');
 if(el&&!matchMedia("(prefers-reduced-motion: reduce)").matches){
  const turn=flipped?180:90;el.animate([{transform:"rotate(-"+turn+"deg)"},{transform:"rotate(0deg)"}],{duration:200,easing:"ease-out"});
 }
 if(onBoard&&statuses().flat().every(v=>v==="correct")){finish();return}
 message(flipped?"No room for a quarter-turn. Domino flipped 180° instead.":onBoard?"Domino rotated on the board.":"Domino rotated. Drag it onto the board.");
}
function place(id,r,c){if(won||id===null)return;const t=tiles.find(t=>t.id===id);if(!t||t.fixed)return;if(!fits(t,r,c)){message("That domino won’t fit there. Rotate it or try another square.","error");return}snapshot();t.r=r;t.c=c;selected=null;hintState=null;hoverIndex=null;render();const s=statuses().flat();if(s.every(v=>v==="correct")){finish();return}message(s.includes("incorrect")?"A completed word doesn't match its clue. Keep adjusting.":"Nice! Keep building your words.",s.includes("incorrect")?"error":"success")}
function remove(id){if(won)return;const t=tiles.find(t=>t.id===id);if(t.fixed)return;snapshot();t.r=null;t.c=null;selected=id;hintState=null;render();message("Domino returned to the rack. Place it somewhere new.")}
function undo(){if(!history.length||won)return;const old=history.pop();tiles=old.tiles;selected=old.selected;moves=old.moves;hintState=null;render();message("Last move undone.")}
async function hint(){
 if(won||nativeBusy)return;
 if(hintBalance===0){openHintShop();return}
 if(hintState&&selected!==null){message("Your hint is already showing. Place the highlighted domino.","success");return}
 const t=tiles.find(t=>!t.fixed&&t.r===null&&fits(t,t.solution.r,t.solution.c,t.solution.rot));
 const bad=!t&&tiles.find(t=>!t.fixed&&t.r!==null&&(t.r!==t.solution.r||t.c!==t.solution.c||t.rot!==t.solution.rot));
 if(!t&&!bad){message("Try moving a placed domino to free up space.");return}
 const before={tiles:clone(),selected,history:JSON.parse(JSON.stringify(history)),hintState,moves,hints};
 if(nativeAvailable){setNativeBusy(true);nativeSpending=true;hints++}else if(!spendHint())return;
 if(t){selected=t.id;t.rot=t.solution.rot;hintState=cellsFor(t,t.solution.r,t.solution.c,t.solution.rot)}
 else {snapshot();bad.r=null;bad.c=null;selected=bad.id;hintState=null}
 if(nativeAvailable){
  saveBoard();
  try{await nativeCall("spend",{amount:1,game:JSON.stringify(campaign)});}
  catch(e){({tiles,selected,history,hintState,moves,hints}=before);nativeSpending=false;setNativeBusy(false);render();message("Hint unavailable. Please try again.","error");return}
  nativeSpending=false;setNativeBusy(false);
 }
 render();message(t?"Hint: place the highlighted domino in the glowing squares.":"Hint: this domino was in the wrong position. Try it elsewhere.","success");
}
function domino(t,onBoard=false){let el=document.createElement("button");el.className="domino"+(t.rot%2?" vertical":"")+(t.fixed?" fixed":"")+(selected===t.id?" selected":"");el.type="button";el.setAttribute("aria-label",(t.rot>=2?[...t.letters].reverse():t.letters).join(" ") +(t.fixed?", fixed":onBoard?", tap to rotate on board":", tap to rotate"));el.draggable=false;el.dataset.tile=t.id;
 const letters=t.rot>=2?[...t.letters].reverse():t.letters;
 letters.forEach((l,i)=>{let sp=document.createElement("span");sp.className="letter";sp.textContent=l;if(onBoard){const p=cellsFor(t)[i];celebrateLetter(sp,p.r,p.c)}el.append(sp)});
 if(onBoard){const unit=100/boardSize();el.style.left="calc("+t.c*unit+"% + 3px)";el.style.top="calc("+t.r*unit+"% + 3px)";el.style.width="calc("+(t.rot%2?unit:2*unit)+"% - 6px)";el.style.height="calc("+(t.rot%2?2*unit:unit)+"% - 6px)"}
 el.onclick=()=>{if(el.dataset.dragged==="yes"){delete el.dataset.dragged;return}rotate(t.id)};
 if(!t.fixed&&!won)el.addEventListener("pointerdown",e=>startDrag(e,t,el));
 return el}
function clearPreview(){document.querySelectorAll(".cell").forEach(e=>e.classList.remove("preview","badpreview"))}
function highlight(t,r,c){clearPreview();const ok=fits(t,r,c);cellsFor(t,r,c).forEach(p=>{if(p.r>=0&&p.r<boardSize()&&p.c>=0&&p.c<boardSize())$("board").children[p.r*boardSize()+p.c].classList.add(ok?"preview":"badpreview")})}
function preview(i){if(drag?.active)return;clearPreview();if(selected===null)return;const t=tiles.find(t=>t.id===selected);if(t)highlight(t,Math.floor(i/boardSize()),i%boardSize())}
function startDrag(e,t,el){
 if(e.button!==0||!e.isPrimary||drag||won)return;
 const bounds=el.getBoundingClientRect();
 delete el.dataset.dragged;
 drag={id:t.id,t,el,pointerId:e.pointerId,x:e.clientX,y:e.clientY,fx:Math.max(0,Math.min(1,(e.clientX-bounds.left)/bounds.width)),fy:Math.max(0,Math.min(1,(e.clientY-bounds.top)/bounds.height)),active:false};
}
function dropAnchor(d,x,y){
 const b=$("board").getBoundingClientRect(),cw=b.width/boardSize(),ch=b.height/boardSize();
 const w=cw*(d.t.rot%2?1:2)-6,h=ch*(d.t.rot%2?2:1)-6;
 const left=x-d.fx*w,top=y-d.fy*h;
 const inside=x>=b.left&&x<=b.right&&y>=b.top&&y<=b.bottom;
 return {r:Math.floor((top+ch/2-b.top)/ch),c:Math.floor((left+cw/2-b.left)/cw),left,top,w,h,inside};
}
window.addEventListener("pointermove",e=>{
 const d=drag;if(!d||e.pointerId!==d.pointerId)return;
 if(!d.active){if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<6)return;d.active=true;d.el.dataset.dragged="yes";d.el.classList.add("drag-source");d.el.setPointerCapture?.(e.pointerId);d.ghost=d.el.cloneNode(true);d.ghost.className="domino drag-ghost"+(d.t.rot%2?" vertical":"");d.ghost.setAttribute("aria-hidden","true");d.ghost.tabIndex=-1;document.body.append(d.ghost);document.body.classList.add("is-dragging");}
 e.preventDefault();
 const a=dropAnchor(d,e.clientX,e.clientY);
 Object.assign(d.ghost.style,{left:a.left+"px",top:a.top+"px",width:a.w+"px",height:a.h+"px"});
 if(a.inside)highlight(d.t,a.r,a.c);else clearPreview();
 const rb=$("rack").getBoundingClientRect();$("rack").classList.toggle("drop-target",d.t.r!==null&&e.clientX>=rb.left&&e.clientX<=rb.right&&e.clientY>=rb.top&&e.clientY<=rb.bottom);
},{passive:false});
function endDrag(e,cancel=false){
 const d=drag;if(!d||e.pointerId!==d.pointerId)return;drag=null;if(!d.active)return;
 d.ghost?.remove();d.el.classList.remove("drag-source");document.body.classList.remove("is-dragging");$("rack").classList.remove("drop-target");clearPreview();
 if(cancel)return;
 const a=dropAnchor(d,e.clientX,e.clientY),rb=$("rack").getBoundingClientRect();
 if(a.inside&&fits(d.t,a.r,a.c)){if(d.t.r!==a.r||d.t.c!==a.c)place(d.id,a.r,a.c);return}
 if(d.t.r!==null&&e.clientX>=rb.left&&e.clientX<=rb.right&&e.clientY>=rb.top&&e.clientY<=rb.bottom){remove(d.id);return}
 message(a.inside?"That domino won’t fit there. Rotate it or try another square.":"Domino returned to its previous position.",a.inside?"error":"");
}
window.addEventListener("pointerup",e=>endDrag(e));
window.addEventListener("pointercancel",e=>endDrag(e,true));
function render(){const n=boardSize(),ss=statuses();updateCelebrations(ss);const correct=ss.flat().filter(s=>s==="correct").length;updateBalance();updateProgress();
 $("count").textContent=correct+" / "+(n*2)+" words";$("objective").textContent="Complete all "+(n*2)+" words";$("meter").style.width=correct/(n*2)*100+"%";$("boardarea").dataset.size=n;$("boardarea").style.setProperty("--size",n);$("rack").dataset.size=n;document.querySelectorAll(".clue-heading small").forEach(e=>e.textContent=n+" letters");$("board").setAttribute("aria-label",n+" by "+n+" letter board");
 for(const [id,d] of [["collabels",1],["rowlabels",0]]){$(id).replaceChildren(...ss[d].map((s,i)=>{const e=document.createElement("button");e.className=s;e.textContent=d?"ABCDEF"[i]:i+1;e.setAttribute("aria-label",(d?"Down ":"Across ")+e.textContent+" clue");e.onclick=()=>message((d?"Down ":"Across ")+e.textContent+": "+(d?puzzle.downClues[i]:puzzle.clues[i]));return e}))}
 const board=$("board");board.replaceChildren();for(let i=0;i<n*n;i++){const r=Math.floor(i/n),c=i%n,el=document.createElement("button");el.className="cell";if(hintState?.some(p=>p.r===r&&p.c===c))el.classList.add("hint");el.setAttribute("aria-label","Row "+(r+1)+", column "+"ABCDEF"[c]);el.onclick=()=>{if(selected===null)message("Tap a domino to rotate and select it, or drag it onto the board.");else place(selected,r,c)};el.onpointerenter=()=>{if(selected!==null)preview(i)};el.onpointerleave=()=>{if(!drag?.active)clearPreview()};board.append(el)}
 tiles.filter(t=>t.r!==null).forEach(t=>board.append(domino(t,true)));
 if(puzzle.single){
  const single=document.createElement("div");single.className="domino fixed single-letter";single.setAttribute("aria-label",puzzle.single.l+", fixed single letter");
  const u=100/n;Object.assign(single.style,{left:"calc("+puzzle.single.c*u+"% + 3px)",top:"calc("+puzzle.single.r*u+"% + 3px)",width:"calc("+u+"% - 6px)",height:"calc("+u+"% - 6px)"});
  const letter=document.createElement("span");letter.className="letter";letter.textContent=puzzle.single.l;celebrateLetter(letter,puzzle.single.r,puzzle.single.c);single.append(letter);board.append(single);
 }
 const rack=$("rack");rack.replaceChildren();for(const t of tiles.filter(t=>!t.fixed)){const slot=document.createElement("div");slot.className="rackslot";if(t.r===null)slot.append(domino(t));rack.append(slot)}
 const remain=tiles.filter(t=>t.r===null).length;$("rackcount").textContent=remain+" left";
 for(const [id,d] of [["across",0],["down",1]]){$(id).replaceChildren(...(d?puzzle.downClues:puzzle.clues).map((clue,i)=>{const el=document.createElement("div");el.className="clue "+ss[d][i];const tag=document.createElement("span");tag.className="id";tag.textContent=d?"ABCDEF"[i]:i+1;const text=document.createElement("span");text.textContent=clue;el.append(tag,text);if(ss[d][i]!=="empty"){const mark=document.createElement("span");mark.className="mark"+(ss[d][i]==="incorrect"?" err":"");mark.textContent=ss[d][i]==="correct"?"✓":"!";el.append(mark)}return el}))}
 $("undo").disabled=history.length===0||won;$("hint").disabled=won;saveBoard();
}
function showModal(html,sheet=false){$("modal").classList.toggle("sheetback",sheet);$("dialog").classList.toggle("shop-sheet",sheet);$("dialog").innerHTML=html;$("modal").hidden=false;$("dialog").querySelector("button")?.focus()}
function openHintShop(){
 if(winTimer!==null)return;
 activePack=1;
 showModal('<div class="sheet-handle" aria-hidden="true"></div><div class="sheet-heading"><div class="shop-heading-icon" aria-hidden="true">✧</div><button class="sheet-close" id="close-shop" aria-label="Close hint shop">×</button></div><h2 id="modal-title">More hints</h2><p class="shop-balance"><strong>'+hintBalance+'</strong> hints remaining</p><p class="shop-intro">Get a nudge when you’re stuck. Hints reveal where to place a domino and carry over between levels.</p><div id="pack-list" class="pack-list" role="group" aria-label="Hint packs">'+PACKS.map((p,i)=>'<button class="pack'+(i===activePack?' chosen':'')+'" data-pack="'+i+'" aria-pressed="'+(i===activePack)+'"><span class="pack-icon" aria-hidden="true">✧</span><span class="pack-copy"><strong>'+p.count+' hints</strong><small>'+p.name+'</small></span><span class="pack-price">'+p.price+'</span><span class="pack-radio" aria-hidden="true"></span></button>').join("")+'</div><button id="purchase-pack" class="primary purchase-pack"></button><p class="shop-disclaimer">'+(nativeAvailable?'Purchases are processed by the App Store.':'Prototype purchase · No payment collected')+'</p>',true);
 let products=[];const updatePack=()=>{document.querySelectorAll(".pack").forEach((button,i)=>{button.classList.toggle("chosen",i===activePack);button.setAttribute("aria-pressed",i===activePack)});const p=PACKS[activePack];$("purchase-pack").textContent="Get "+p.count+" hints · "+p.price;if(nativeAvailable)$("purchase-pack").disabled=!products.some(x=>x.amount===p.count)};
 document.querySelectorAll(".pack").forEach((button,i)=>button.onclick=()=>{activePack=i;updatePack()});
 $("close-shop").onclick=closeModal;
 updatePack();const button=$("purchase-pack");
 if(nativeAvailable){
  button.disabled=true;button.textContent="Loading App Store…";
  nativeCall("products").then(res=>{if(!$("purchase-pack")||$("purchase-pack")!==button)return;products=res.products;products.forEach(item=>{const i=PACKS.findIndex(p=>p.count===item.amount);if(i>=0){PACKS[i].price=item.price;document.querySelectorAll(".pack-price")[i].textContent=item.price;}});updatePack();button.disabled=!products.some(x=>x.amount===PACKS[activePack].count);}).catch(()=>{button.textContent="Store unavailable";});
 }
 button.onclick=async()=>{const p=PACKS[activePack];if(!nativeAvailable){setHintBalance(hintBalance+p.count);closeModal();message(p.count+" hints added. Ready to keep playing!","success");return}
  const product=products.find(x=>x.amount===p.count);if(!product||nativeBusy)return;
  setNativeBusy(true);button.disabled=true;button.textContent="Completing purchase…";
  try{const result=await nativeCall("purchase",{product:product.id});if(result.status==="purchased"){closeModal();message(p.count+" hints added. Ready to keep playing!","success")}else if(result.status==="pending"){closeModal();message("Purchase pending approval.")} }
  catch(e){message("The purchase couldn’t be completed.","error")}
  finally{setNativeBusy(false);if($("purchase-pack")===button){updatePack();button.disabled=!products.some(x=>x.amount===PACKS[activePack].count);}}
 };
}
function closeModal(){$("modal").hidden=true;$("modal").classList.remove("sheetback");$("dialog").classList.remove("shop-sheet")}
function finish(){if(won)return;won=true;winCelebrationStart=performance.now();wordCelebrations.clear();closeModal();if(!replaying&&campaign.progress[level]===boardIndex){campaign.progress[level]++;campaign.active=null;delete campaign.activeBoards[level];saveCampaign()}render();startFireworks();message("Every word is correct!","success");winTimer=setTimeout(()=>{winTimer=null;clearFireworks();winCelebrationStart=null;if(!won)return;render();showModal('<div class="winicon">✦</div><h2 id="modal-title">'+(totalSolved()===TOTAL_BOARDS&&!replaying?'100 boards solved!':!replaying&&campaign.progress[level]===BOARDS_PER_LEVEL?'Level '+(level+1)+' complete!':'Beautifully connected!')+'</h2><p>Level '+(level+1)+' · Board '+(boardIndex+1)+' of '+BOARDS_PER_LEVEL+' solved. '+totalSolved()+' of '+TOTAL_BOARDS+' boards complete.</p><div class="toaststat"><span>Moves <strong>'+moves+'</strong></span><span>Hints <strong>'+hints+'</strong></span></div><button class="primary" id="next">'+nextLabel()+'</button><button class="secondary" id="stay">View board</button>');$("next").onclick=advanceBoard;$("stay").onclick=closeModal},WIN_CELEBRATION_MS)}
$("hintbalance").onclick=openHintShop;
$("start-over").onclick=confirmStartOver;$("undo").onclick=undo;$("hint").onclick=hint;$("reset").onclick=newPuzzle;$("help").onclick=()=>{if(winTimer!==null)return;showModal('<h2 id="modal-title">How to play</h2><p>Build a crossword with two-letter dominoes.</p><ol><li>Read the across and down clues.</li><li>Drag a domino onto the board. You can also tap a domino, then tap its starting square.</li><li>Tap the domino itself to rotate it in its holder or on the board. A crowded domino can flip 180° when a quarter-turn won’t fit.</li><li>Drag a placed domino to move it or return it to the rack. Starter pieces marked with a dot are fixed.</li><li>Use every domino and match all across and down clues to win. Levels 1–5 have 4×4 boards, and 6–10 have 5×5 boards. Every board starts with one fixed domino; 5×5 boards also have one fixed single letter; the vocabulary and overall estimated challenge increase as you advance. Complete ten boards per level to advance; your solved boards are remembered. Tap the new puzzle button for a different board at your current difficulty.</li></ol><button class="primary" id="gotit">Let’s play</button>');$("gotit").onclick=closeModal};
$("modal").onclick=e=>{if(e.target===$("modal"))closeModal()};document.addEventListener("keydown",e=>{if(e.key==="Escape")closeModal();if(e.key.toLowerCase()==="r"&&$("modal").hidden)rotate()});
if(nextUnfinishedLevel()===-1)campaign=newCampaign([...campaign.boards,...campaign.discarded],lifetimeSolved());
loadLevel(Math.max(0,nextUnfinishedLevel()));
bootstrapping=false;
if(nativeSession?.balance.cloudGame)message("Your saved game was restored from iCloud.","success");
