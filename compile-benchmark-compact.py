import pathlib,subprocess,time,statistics,json,os,hashlib,sys
here=pathlib.Path(__file__).resolve().parent; eq=here/'benchmarks'/'chess'/'compact-equivalent'
scratch=pathlib.Path('/tmp/trash-chess-timed-compact-20261231');scratch.mkdir(exist_ok=True)
env=os.environ.copy();root='/tmp/five-tools';llvm=root+'/clang-root/usr/lib/llvm-19/bin'
env.update(HOME=root+'/home',BLOOD_CACHE_DIR=str(scratch/'blood-cache'),PATH=llvm+':'+env['PATH'],LD_LIBRARY_PATH=root+'/clang-root/usr/lib/x86_64-linux-gnu',BLOOD_CC=llvm+'/clang',BLOOD_WASM_LD=llvm+'/wasm-ld')
commands={
'Trash-WASM':lambda i:(['node','build-chess.cjs',str(scratch/f'trash{i}.wasm')],here,None,scratch/f'trash{i}.wasm'),
'Trash-WASM-pack':lambda i:(['node','build-chess.cjs',str(scratch/f'trashpack{i}.wasm'),'--verify'],here,None,scratch/f'trashpack{i}.wasm'),
'Rust-WASM':lambda i:([root+'/prefix/bin/rustc','--edition=2021','--target','wasm32-unknown-unknown','--crate-type','cdylib','-C','opt-level=3','-C','panic=abort','-C','strip=symbols','-A','warnings','chess.rs','-o',str(scratch/f'rust{i}.wasm')],eq,None,scratch/f'rust{i}.wasm'),
'Blood-WASM':lambda i:([root+'/blood/blood','build','chessbench.w_reset','--target','wasm32-unknown-unknown','--emit','cdylib','--release','--opt','3','-o',str(scratch/f'blood{i}.wasm')],eq,env,scratch/f'blood{i}.wasm'),
'Python-bytecode':lambda i:([sys.executable,'-c','import py_compile,sys;py_compile.compile(sys.argv[1],cfile=sys.argv[2],doraise=True)',str(eq/'chess.py'),str(scratch/f'python{i}.pyc')],eq,None,scratch/f'python{i}.pyc')
}
result={}
for i in range(5):
 for name,f in commands.items():
  cmd,cwd,en,out=f(i);t=time.perf_counter();p=subprocess.run(cmd,cwd=cwd,env=en,capture_output=True,text=True);elapsed=(time.perf_counter()-t)*1000
  if p.returncode: print(name,p.stderr[-2500:],flush=True);raise SystemExit(p.returncode)
  assert out.is_file();row={'ms':round(elapsed,2),'bytes':out.stat().st_size,'sha256':hashlib.sha256(out.read_bytes()).hexdigest()}
  result.setdefault(name,[]).append(row);print(i,name,row['ms'],row['bytes'],flush=True)
summary={name:{'firstMs':v[0]['ms'],'warmMedianMs':round(statistics.median(x['ms'] for x in v[1:]),2),'bytes':v[-1]['bytes'],'allMs':[x['ms'] for x in v]} for name,v in result.items()}
json.dump({'runs':result,'summary':summary,'method':'Five sequential rounds; every build new output file; Blood first fresh dedicated cache, next same cache; process start included; Rust O3, Blood --release --opt 3, Trash baseline direct code generation, Python py_compile bytecode only; no user PC; compiler-only stage, generated baseline sources same AST, no claim equal optimizer maturity.'},open(here/'benchmarks'/'chess'/'compile-results-compact.json','w'),indent=2)
print(json.dumps(summary,indent=2),flush=True)
