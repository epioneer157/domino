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
