// Host only. The generated x64 objects implement all eight Trash functions.
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include "trash_world.h"

static int32_t state[STATE_WORDS];
static uint32_t rng;
static uint32_t random32(void) {
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return rng;
}
static void fill(int32_t *a, int lo, int hi) {
    for (int i=0;i<100000;i++) a[i]=lo+(int)(random32()%(unsigned)(hi-lo));
}
static void init(void) {
    memset(state,0,sizeof(state));
    rng=173429;
    fill(&state[PX],64,32704);
    fill(&state[PY],64,16320);
    fill(&state[VX],-8,9);
    fill(&state[VY],-8,9);
    state[PX]=state[PX+1]=state[PY]=state[PY+1]=64;
    state[PX+2]=32703; state[PY+2]=16319;
    state[VX+2]=state[VY+2]=15;
    for(int i=0;i<16384;i++) state[HEIGHT+i]=-1;
    for(int i=0;i<1048576;i++) state[VOX+i]=-1;
}

static unsigned calls;
static uint64_t total_steps;
static FILE *dump;
static void check(int status, const char *name) {
    if (status || state[1]<0 || state[1]>50000) {
        fprintf(stderr,"%s failed (call %u, status %d)\n",name,calls,status);
        exit(2);
    }
    calls++;
    total_steps+=50000-state[1];
    if (dump && fwrite(state,sizeof(int32_t),2,dump)!=2) exit(3);
}
#define CALL(fn, a, b, c, d) do { \
    state[2]=(a); state[3]=(b); state[4]=(c); state[5]=(d); \
    check(trash_##fn(state,STATE_WORDS,50000),#fn); \
} while(0)

static uint32_t checksum(void) {
    uint32_t result=2166136261u;
    for (size_t i=DATA_WORD;i<DATA_WORD+DATA_CELLS;i++)
        result=(result^(uint32_t)state[i])*16777619u;
    return result;
}
static void emit_state(void) {
    if (dump && fwrite(state+DATA_WORD,sizeof(int32_t),DATA_CELLS,dump)!=DATA_CELLS) exit(3);
}
int main(int argc,char **argv) {
    if (argc==3 && !strcmp(argv[1],"--dump")) {
        dump=fopen(argv[2],"wbx");
        if(!dump) {perror("dump");return 3;}
    } else if (argc!=1) {fprintf(stderr,"Usage: trash-world [--dump new-file]\n");return 3;}
    init();
    CALL(lattice,-15,127,92417,0);
    CALL(sample,-35,127,92417,0);
    printf("Trash r46 | native x64 | 100000 agents\n");
    for(int step=0;step<4;step++) {
        for(int i=0;i<131072;i+=32768) CALL(reset,i,0,0,0);
        for(int i=0;i<100000;i+=1024) CALL(insert,i,100000-i<1024?100000-i:1024,0,0);
        int hits=0;
        for(int i=0;i<100000;i+=32) {CALL(contacts,i,32,0,0);hits+=state[0];}
        for(int i=0;i<100000;i+=512) CALL(integrate,i,100000-i<512?100000-i:512,19000,7850);
        printf("Tick %d: %d contacts\n",step+1,hits);
        emit_state();
    }
    for(int i=0;i<16384;i+=128) CALL(terrain,i,92417,0,0);
    for(int i=0;i<16384;i+=64) CALL(blocks,i,0,0,0);
    emit_state();
    if(dump && fclose(dump)) return 3;
    unsigned counts[6]={0};
    for(int i=0;i<1048576;i++) {
        unsigned block=(unsigned)state[VOX+i];
        if (block>=6) return 4;
        counts[block]++;
    }
    printf("128 x 128 x 64 | 1048576 blocks | seed 92417\n");
    printf("Air %u | rock %u | soil %u | grass %u | water %u | snow %u\n",
        counts[0],counts[1],counts[2],counts[3],counts[4],counts[5]);
    uint32_t hash=checksum();
    printf("Calls: %u | steps: %llu | checksum: %08x\n",calls,(unsigned long long)total_steps,hash);
    if(hash!=EXPECTED_HASH || total_steps!=EXPECTED_STEPS || calls!=EXPECTED_CALLS) {
        fprintf(stderr,"FAILED: native output differs from the reference run.\n");return 1;
    }
    puts("PASS: native state checksum and execution totals match WASM.");
    return 0;
}
