const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
let html=fs.readFileSync(path.join(root,'dist/index.html'),'utf8');
for(const name of ['puzzles.js','large-puzzles.js','game.js']){
 const script=fs.readFileSync(path.join(root,'dist',name),'utf8');
 if(/<\/script/i.test(script))throw Error('Unexpected script close tag');
 html=html.replace('<script src="'+name+'"></script>',()=>'<script>\n'+script+'\n</script>');
}
fs.writeFileSync(path.join(root,'ios/DominoWords/Game.html'),html);
