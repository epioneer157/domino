const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const html=fs.readFileSync('dist/index.html','utf8');
const game=fs.readFileSync('dist/game.js','utf8');
test('level display is not selectable',()=>{
 assert.match(html,/<div id="leveltitle" aria-live="polite">Level 1<\/div>/);
 assert.doesNotMatch(html,/<select[^>]*id="leveltitle"/);
 assert.doesNotMatch(game,/leveltitle"\)\.onchange/);
 assert.match(game,/loadLevel\(Math.max\(0,nextUnfinishedLevel\(\)\)\)/);
});
test('native hint store uses StoreKit and three pack counts',()=>{
 const s=fs.readFileSync('ios/DominoWords/DominoWordsStore.swift','utf8');
 for(const n of [5,15,40])assert.match(s,new RegExp('com.epioneer.dominowords.hints.'+n+'"'));
 assert.match(s,/case let .verified\(transaction\)/);assert.match(s,/await transaction.finish\(\)/);
 assert.match(game,/nativeCall\("purchase"/);assert.match(game,/nativeCall\("spend"/);
});

test('native game fills the viewport while web controls respect safe areas',()=>{
 const app=fs.readFileSync('App.tsx','utf8');
 assert.doesNotMatch(app,/SafeAreaView/);
 assert.match(app,/<View style=\{styles\.screen\}>/);
 assert.match(app,/contentInsetAdjustmentBehavior="never"/);
 assert.match(app,/containerStyle=\{styles\.gameWebView\}/);
 assert.match(html,/viewport-fit=cover/);
 for(const edge of ['top','bottom','left','right'])assert.ok(html.includes('padding-'+edge+':env(safe-area-inset-'+edge+',0px)'));
 assert.match(html,/\.dialogback:not\(\.sheetback\).*safe-area-inset-top/);
});

test('start over requires exact confirmation and preserves the hint ledger',()=>{
 assert.match(html,/id="start-over">Start Over<\/button>/);
 assert.doesNotMatch(html,/class="tip"/);
 assert.match(game,/go.disabled=input.value!=="restart"/);
 assert.match(game,/if\(input.value!=="restart"\)return;campaign=newCampaign\(\);loadLevel\(0\)/);
});
test('cloud backup uses local atomic saves, restores new snapshots and protects pristine launches',()=>{
 const swift=fs.readFileSync('ios/DominoWords/DominoWordsStore.swift','utf8');
 const entitlements=fs.readFileSync('ios/DominoWords/DominoWords.entitlements','utf8');
 assert.match(swift,/NSUbiquitousKeyValueStore.default/);
 assert.match(swift,/stagingKey \?\? cloudKey/);
 assert.match(swift,/record.pendingID = UUID\(\).uuidString/);
 assert.match(swift,/func validateGeneration/);
 assert.match(swift,/record.pendingCredits/);
 assert.match(swift,/record.pendingSpendIDs/);
 assert.match(game,/generation:nativeSession.balance.generation/);
 assert.match(fs.readFileSync('App.tsx','utf8'),/installSession\(fresh\)/);
 assert.match(swift,/try data.write\(to: url, options: .atomic\)/);
 assert.match(game,/bootstrap:bootstrapping/);
 assert.match(entitlements,/com.apple.developer.ubiquity-kvstore-identifier/);
});
