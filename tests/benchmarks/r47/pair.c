// Standalone checked x64 comparison. No Node, Blood or Rust at runtime.
#define _POSIX_C_SOURCE 200809L
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifdef _WIN32
#include <windows.h>
#else
#include <time.h>
#endif
static void fail(const char *why) {
    fprintf(stderr,"FAIL: %s\n",why);
    exit(2);
}
enum engine { TRASH, PLAIN };
#include "dispatch.h"
#include "checks.h"
static int32_t inputs[CELLS];

static double now(void) {
#ifdef _WIN32
    static LARGE_INTEGER freq;
    LARGE_INTEGER t;
    if (!freq.QuadPart && !QueryPerformanceFrequency(&freq)) fail("timer");
    if (!QueryPerformanceCounter(&t)) fail("counter");
    return 1000.0 * t.QuadPart / freq.QuadPart;
#else
    struct timespec t;
    if (clock_gettime(CLOCK_MONOTONIC,&t)) fail("clock");
    return 1000.0*t.tv_sec + t.tv_nsec/1e6;
#endif
}
static void check(int phase, enum engine backend) {
    uint32_t h=2166136261u;
    for (int i=0; i<CELLS; i++) h=(h^(uint32_t)data[i])*16777619u;
    if (h!=hashes[phase]) fail(backend==PLAIN?"r46 checksum":"r47 checksum");
}
#include "stages.h"

static uint32_t rng=173429;
static void init(int offset,int lo,int hi) {
    for (int i=0; i<100000; i++) {
        rng^=rng<<13; rng^=rng>>17; rng^=rng<<5;
        inputs[offset+i]=lo+(int)(rng%(uint32_t)(hi-lo));
    }
}
enum { ROUNDS=36, WARMUPS=6 };
static int compare(const void *a,const void *b) {
    double x=*(const double *)a,y=*(const double *)b;
    return (x>y)-(x<y);
}
static double median(double *values) {
    qsort(values,ROUNDS,sizeof(double),compare);
    return (values[ROUNDS/2-1]+values[ROUNDS/2])/2;
}
int main(void) {
    puts("Trash x64   /   r46 vs r47   /   100,000 agents + 1,048,576 blocks");
    puts("6 warm-ups + 36 rounds per build. Checking all 5 snapshots each run...");
    fflush(stdout);
    init(IDX_px,64,32704); init(IDX_py,64,16320); init(IDX_vx,-8,9); init(IDX_vy,-8,9);
    inputs[IDX_px]=inputs[IDX_px+1]=inputs[IDX_py]=inputs[IDX_py+1]=64;
    inputs[IDX_px+2]=32703; inputs[IDX_py+2]=16319; inputs[IDX_vx+2]=inputs[IDX_vy+2]=15;
    for (int i=0;i<16384;i++) inputs[IDX_height+i]=-1;
    for (int i=0;i<1048576;i++) inputs[IDX_vox+i]=-1;
    double samples[2][3][ROUNDS];
    for (int i=-WARMUPS; i<ROUNDS; i++) for (int j=0; j<2; j++) {
        enum engine e=(i+WARMUPS+j)%2 ? TRASH : PLAIN;
        struct times t=measure(e);
        if (i>=0) {
            samples[e][0][i]=t.grid+t.contacts+t.update;
            samples[e][1][i]=t.terrain+t.blocks;
            samples[e][2][i]=t.contacts;
        }
    }
    const char *names[]={"Physics tick","World generation","  Contacts/tick"};
    puts("\nMedian ms                 r46        r47      speedup");
    for (int j=0; j<3; j++) {
        double old=median(samples[PLAIN][j]),newer=median(samples[TRASH][j]);
        printf("%-20s %8.3f   %8.3f      %.2fx\n",names[j],old,newer,old/newer);
    }
    printf("\nPASS   /   checksum %08x   /   contacts 16643, 12257, 8694, 6842\n",(unsigned)hashes[4]);
    return 0;
}
