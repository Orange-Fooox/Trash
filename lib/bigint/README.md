# Portable limb kernel (R6, experimental)
The arithmetic in `limbs.trash` is written in Trash using ordinary i32 operations, without JS BigInt imports. It handles signed magnitudes up to 4096 bits. It is not yet a replacement for the language's JS/WASM BigInt host or a self-host compiler parser extension.

Memory ABI: the first `bank[1799]` words comprise 7 cells, each 257 i32 words: signed limb count, followed by 256 unsigned 16-bit limbs in little-endian order (all unused limbs zero). Cells 0 and 1 are operands; cell 2 is result; other cells and state are private scratch. Initialize inputs as canonical signed magnitudes. `compare()` returns -1/0/1; 2 means invalid input. `combine(0)` adds, `combine(1)` subtracts. `mulstart()` followed by `mulstep()` while status=1 computes product. `divstart(0)` followed by `divstep()` while status=1 computes quotient truncated towards zero; `divstart(1)` computes remainder with the dividend's sign. Operations copy inputs into private scratch before chunked execution. All arithmetic functions return 0 success, 1 needs more work, 2 overflow, 3 invalid, 4 busy or 5 division by zero. Errors do not change the result cell. One row of multiplication or four bits of restoring division are processed per call to keep ordinary fuel limits intact. `cancel()` abandons an unfinished arithmetic operation. Reset the budget for each explicitly bounded external call.

Reproducible: `node tests/bigint-limb-kernel.cjs` compiles the same file with the JS compiler and the exact self-host seed, exercises exact signed arithmetic against independent host oracles. `node tests/bigint-limb-native.cjs` compiles actual ELF/COFF machine code and invokes it through a C driver, checking results and guard words. On Linux the COFF object is converted for linking while retaining the Windows x64 calling convention; Windows CI tests the actual COFF target. No ABI bridge is implicit.

## R7 typed source lowering

```trash
$f(a:big,b:big):big{@v:big=a+b;v*=3n;^v-b}
```

Run `node src/bigint/portable.cjs example.trash f native 9007199254740993 11` (or `js`, `selfhost`). The output is exact JSON with decimal string and `valueType`. The JS parser checks the original types; straight-line local assignments become immutable slots and bounded arithmetic calls. The self-host backend compiles the lowered ordinary-i32 kernel without JS arithmetic. The native backend builds checked machine-code objects plus a C dispatcher, using binary limb input/output; the wrapper converts decimal strings via small exact integer operations, not JS BigInt. The standalone self-host parser is not claimed to parse `big`. Restriction: all parameters/locals must be big, return big or final comparison i32; no control flow, arrays/globals, external calls or recursion. Maximum 128 slots, 64 operations. Tests verify actual ELF/COFF, both WASM compilers, decimal boundaries, errors, and refusals of unsupported constructs.

## R8 control flow

The typed front end emits bounded control-transfer instructions alongside kernel arithmetic. Locals occupy stable cells, calls copy arguments into independent inlined frames, recursive call graphs are rejected. Only the taken branch is evaluated; comparisons and logical results use canonical 0/1 slots. Supports while, literal repeat, break/continue, early return, short-circuit and nonrecursive same-module function calls. A common 32,768-step/call budget stops runaway loops; 128 slots and 256 static plan instructions. i32 parameters and local variables, arbitrary array/global state, and standalone selfhost big syntax remain unsupported.

## R9 typed i32 alongside big

Parameters, locals and return values may independently be i32 or big; the original type checker rejects mixed arithmetic. Ordinary i32 values are stored in canonical cells and processed by the compiled Trash scalar kernel using exact wrapping +, -, *, signed comparisons, / and %, six bitwise intrinsics and dynamic repeat. Division by zero and INT_MIN / -1 are explicit errors. Decimal i32 arguments may be provided as valid JS numbers or strings; big arguments remain exact decimal strings. The remaining exclusions are arrays/globals, external calls/recursive graphs, f32/f64 and standalone selfhost big grammar.

## R10 arrays and captured globals

Fixed i32/big arrays and statically initialized captured globals are laid out in canonical slots. Dynamic indexing uses compiled bounds-check, load and store operations; compound updates snapshot the index and old value before evaluating their RHS. Functions share the same memory throughout one invocation, including nested calls. One-shot portable calls always start from a fresh instance or native process; persistence between independent calls is not claimed. Total storage remains bounded to 128 slots, including variables, constants, arrays and temporaries. Raw slices/bulk memory instructions, f32/f64 and external/recursive calls remain unsupported on this separate path.

## R11 explicit persistent sessions

`const session = (await wasm(plan, "selfhost")).session(); await session.call(["1"]); session.reset();` (native equivalent is synchronous). Persistent state covers only declared arrays/globals, not temporary slots or caller parameters. The state survives ordinary traps/operation budgets with writes already completed, but invalid arguments do not mutate it; if the host process fails to return a valid result, the previous state remains. Sessions do not share memory and reject concurrent asynchronous mutation. The native dispatcher returns canonical persistent words as a checked binary packet, and arithmetic remains in native Trash code. For CLI JSONL use `--stdio` and send `{"args":["1"]}` or `{"op":"reset"}` lines. Each session is tied to one selected entry function.
