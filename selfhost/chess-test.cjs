process.chdir(__dirname);
const T=require(process.env.TRASH_STAGE0 || '../compiler.js'),fs=require('fs'),assert=require('assert/strict'),{makeCompiler}=require('./bootstrap.cjs');
(async()=>{const c0=await makeCompiler(Buffer.from(fs.readFileSync('compiler.wasm.b64','utf8').trim(),'base64'));const src=fs.readFileSync(process.env.TRASH_CHESS || '../games/chess/chess.trash','utf8');const r={bytes:c0(src),ast:{cells:1613}};const x=await T.createRuntime(r.bytes);
const c=(...a)=>x.call(...a).value, p=(f,t,prom=5)=>c('play',f,t,prom), sq=(s)=>('abcdefgh'.indexOf(s[0])+8*(+s[1]-1)), turn=()=>c('turn'),piece=(s)=>c('square',sq(s));
let passed=0;function test(n,fn){fn();passed++;console.log('PASS',n)}
function setup(side,items){c('clear_position',side);for(const [s,v] of Object.entries(items))c('set_square',sq(s),v)}
function move(a,b,prom=5){assert.equal(p(sq(a),sq(b),prom),1,a+b)}
function snap(){return new Uint8Array(x.exports.memory.buffer).slice(0,r.ast.cells*4)}
function restore(b){new Uint8Array(x.exports.memory.buffer).set(b,0)}
function moves(){let m=[];for(let i=0;i<64;i++){if(Math.sign(c('square',i))!==turn())continue;for(let j=0;j<64;j++){let pawn=Math.abs(c('square',i))===1,promo=pawn&&(j<8||j>=56);for(let z of promo?[2,3,4,5]:[5])if(c('legal',i,j,z))m.push([i,j,z])}}return m}
function perft(depth){if(!depth)return 1;let n=0,m=moves();if(depth===1)return m.length;const b=snap();for(const v of m){assert.equal(p(...v),1);n+=perft(depth-1);restore(b)}return n}
test('initial board and legal move count',()=>{c('reset');assert.equal(piece('a1'),4);assert.equal(piece('e8'),-6);assert.equal(turn(),1);assert.equal(moves().length,20);assert.equal(c('status'),0)});
test('illegal turn and pawn moves',()=>{c('reset');assert.equal(p(sq('e7'),sq('e5')),0);assert.equal(p(sq('e2'),sq('e5')),0);move('e2','e4');assert.equal(turn(),-1);assert.equal(c('info',5),sq('e3'));move('e7','e5')});
test('Fools mate',()=>{c('reset');move('f2','f3');move('e7','e5');move('g2','g4');move('d8','h4');assert.equal(c('check',1),1);assert.equal(c('status'),2);assert.equal(moves().length,0)});
test('castling kingside and queenside',()=>{setup(1,{e1:6,a1:4,h1:4,e8:-6});c('set_info',1,1);c('set_info',2,1);assert(c('legal',sq('e1'),sq('c1'),5));move('e1','g1');assert.equal(piece('g1'),6);assert.equal(piece('f1'),4);assert.equal(piece('h1'),0);assert.equal(c('info',1),0)});
test('castling through check rejected',()=>{setup(1,{e1:6,h1:4,e8:-6,f8:-4});c('set_info',1,1);assert.equal(c('legal',sq('e1'),sq('g1'),5),0)});
test('en passant',()=>{c('reset');move('e2','e4');move('a7','a6');move('e4','e5');move('d7','d5');move('e5','d6');assert.equal(piece('d5'),0);assert.equal(piece('d6'),1)});
test('en passant leaves King in check rejected',()=>{setup(1,{e1:6,e5:1,d5:-1,e8:-4,a8:-6});c('set_info',5,sq('d6'));assert.equal(c('legal',sq('e5'),sq('d6'),5),0)});
test('promotion all 4 variants',()=>{for(let v of [2,3,4,5]){setup(1,{e1:6,e8:-6,a7:1});assert.equal(p(sq('a7'),sq('a8'),1),0);move('a7','a8',v);assert.equal(piece('a8'),v)}});
test('pinned rook cannot expose king',()=>{setup(1,{e1:6,e2:4,e8:-4,a8:-6});assert.equal(c('legal',sq('e2'),sq('f2'),5),0)});
test('stalemate',()=>{setup(-1,{a8:-6,c6:6,b6:5});assert.equal(c('check',-1),0);assert.equal(c('status'),3)});
test('threefold repetition',()=>{c('reset');for(let i=0;i<2;i++){move('g1','f3');move('g8','f6');move('f3','g1');move('f6','g8')}assert.equal(c('repetition'),3);assert.equal(c('status'),4)});
test('insufficient material',()=>{setup(1,{e1:6,e8:-6});assert.equal(c('status'),5);c('set_square',sq('a2'),1);assert.notEqual(c('status'),5)});
test('perft depth 2',()=>{c('reset');assert.equal(perft(2),400)});
console.log('chess tests',passed,'WASM bytes',r.bytes.length);})();
