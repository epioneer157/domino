const test = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('native Swift ledger handles delayed cloud restore and verified transaction replay', {skip:process.platform !== 'darwin' && process.env.TEST_SWIFT !== '1'}, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'domino-ledger-'));
  try {
    const exe = path.join(tmp,'ledger');
    const compile = spawnSync('swiftc', ['-D','LEDGER_TEST','ios/DominoWords/DominoWordsStore.swift','tests/HintLedgerRegression.swift','-o',exe], {encoding:'utf8'});
    assert.equal(compile.status,0,compile.stderr || String(compile.error));
    const run = spawnSync(exe, [], {encoding:'utf8'});
    assert.equal(run.status,0,run.stdout+'\n'+run.stderr);
    assert.match(run.stdout,/Native ledger regression:/);
  } finally { fs.rmSync(tmp,{recursive:true,force:true}); }
});
