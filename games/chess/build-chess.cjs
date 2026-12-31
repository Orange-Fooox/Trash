const fs=require('node:fs'),path=require('node:path');const T=require('../../compiler');
const args=process.argv.slice(2),source=fs.readFileSync(path.join(__dirname,'chess.trash'),'utf8'),r=args.includes('--verify')?T.verifyPack(source):T.compile(source);
const output=args.find(x=>x!=='--verify')||path.join(__dirname,'chess.wasm');fs.writeFileSync(output,r.bytes);
