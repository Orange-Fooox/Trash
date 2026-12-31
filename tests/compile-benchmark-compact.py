import pathlib,subprocess,time,statistics,json,os,hashlib,sys,tempfile,shutil
here=pathlib.Path(__file__).resolve().parent; repo=here.parent; eq=here/'benchmarks'/'chess'/'compact-equivalent'
scratch=pathlib.Path(tempfile.mkdtemp(prefix='trash-chess-timed-compact-'))
env=os.environ.copy();env['BLOOD_CACHE_DIR']=str(scratch/'blood-cache')
rustc=env.get('RUSTC','rustc');blood=env.get('BLOOD','blood')
commands={
'Trash-WASM':lambda i:(['node','games/chess/build-chess.cjs',str(scratch/f'trash{i}.wasm')],repo,None,scratch/f'trash{i}.wasm'),
'Trash-WASM-pack':lambda i:(['node','games/chess/build-chess.cjs',str(scratch/f'trashpack{i}.wasm'),'--verify'],repo,None,scratch/f'trashpack{i}.wasm'),
'Rust-WASM':lambda i:([rustc,'--edition=2021','--target','wasm32-unknown-unknown','--crate-type','cdylib','-C','opt-level=3','-C','panic=abort','-C','strip=symbols','-A','warnings','chess.rs','-o',str(scratch/f'rust{i}.wasm')],eq,None,scratch/f'rust{i}.wasm'),
'Blood-WASM':lambda i:([blood,'build','chessbench.w_reset','--target','wasm32-unknown-unknown','--emit','cdylib','--release','--opt','3','-o',str(scratch/f'blood{i}.wasm')],eq,env,scratch/f'blood{i}.wasm'),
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
shutil.copyfile(scratch/'rust4.wasm',eq/'rust.wasm');shutil.copyfile(scratch/'blood4.wasm',eq/'blood.wasm')
print(json.dumps(summary,indent=2),flush=True)
