// One persistent process for all native runs. Timers exclude IPC and validation.
#define _POSIX_C_SOURCE 200809L
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include "blood_world.h"
static void fail(const char *what) {
    fprintf(stderr, "Native benchmark failed: %s\n", what);
    exit(2);
}
enum engine { TRASH, RUST, BLOOD, PLAIN };
#include "dispatch.h"
static int32_t inputs[CELLS], snapshots[5][CELLS];

static double now(void) {
    struct timespec t;
    if (clock_gettime(CLOCK_MONOTONIC, &t)) fail("clock");
    return 1000.0 * t.tv_sec + t.tv_nsec / 1e6;
}
static void check(int phase, enum engine backend) {
    if (backend == BLOOD && blood_last_trap_code()) fail("Blood trap");
    if (memcmp(data, snapshots[phase], sizeof(inputs))) {
        for (int i = 0; i < CELLS; i++) if (data[i] != snapshots[phase][i]) {
            fprintf(stderr,"Engine %d phase %d cell %d: %d expected %d\n",
                    backend, phase, i, data[i], snapshots[phase][i]);
            fail("state mismatch");
        }
    }
}
#include "stages.h"
static void run(enum engine backend) {
    struct times t=measure(backend);
    printf("[%.9f,%.9f,%.9f,%.9f,%.9f]\n",t.grid,t.contacts,t.update,t.terrain,t.blocks);
    fflush(stdout);
}
int main(void) {
    FILE *file = fopen("oracle.bin","rb");
    if (!file || fread(inputs,sizeof(inputs),1,file)!=1 ||
        fread(snapshots,sizeof(snapshots),1,file)!=1 || fgetc(file)!=EOF) fail("oracle.bin");
    fclose(file);
    int ch;
    while ((ch = getchar()) != EOF) {
        if (ch<'0' || ch>'3') fail("bad engine");
        run((enum engine)(ch-'0'));
    }
    return ferror(stdin) ? 2 : 0;
}
