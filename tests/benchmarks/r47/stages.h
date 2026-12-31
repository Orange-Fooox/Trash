// Shared by the full Linux runner and the standalone Trash A/B executable.
struct times {double grid, contacts, update, terrain, blocks;};
static int batch(int i, int size) {return 100000-i < size ? 100000-i : size;}
static struct times measure(enum engine backend) {
    memcpy(data, inputs, sizeof(inputs));
    double grid = 0, scan = 0, update = 0;
    for (int step = 0; step < 4; step++) {
        int hits = 0;
        double t0 = now();
        for (int i=0; i<131072; i+=32768) run_reset(backend,i);
        for (int i=0; i<100000; i+=1024) run_insert(backend,i,batch(i,1024));
        double t1 = now();
        for (int i=0; i<100000; i+=32) hits += run_contacts(backend,i,32);
        double t2 = now();
        for (int i=0; i<100000; i+=512) run_integrate(backend,i,batch(i,512),19000,7850);
        double t3 = now();
        grid += t1-t0; scan += t2-t1; update += t3-t2;
        if (hits != expected_hits[step]) fail("contact count");
        check(step,backend);
    }
    double t0 = now();
    for (int i=0; i<16384; i+=128) run_terrain(backend,i,92417);
    double t1 = now();
    for (int i=0; i<16384; i+=64) run_blocks(backend,i);
    double t2 = now();
    check(4,backend);
    return (struct times){grid/4,scan/4,update/4,t1-t0,t2-t1};
}
