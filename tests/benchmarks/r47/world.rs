// Same contiguous arena and batch boundaries as world.trash.
// The C host passes an exclusive, aligned arena for the duration of each call.
include!("layout.rs");
type Arena = [i32; CELLS];

#[no_mangle]
pub extern "C" fn rust_reset(m: &mut Arena, start: i32) -> i32 {
    let p = HEAD + start as usize;
    m[p..p + 32768].fill(0);
    0
}

#[no_mangle]
pub extern "C" fn rust_insert(m: &mut Arena, start: i32, n: i32) -> i32 {
    for i in start as usize..(start + n) as usize {
        let cell = ((m[PX + i] >> 6) + 512 * (m[PY + i] >> 6)) as usize;
        m[CHAIN + i] = m[HEAD + cell];
        m[HEAD + cell] = i as i32 + 1;
        m[FX + i] = 0;
        m[FY + i] = 0;
    }
    start + n
}

#[no_mangle]
pub extern "C" fn rust_contacts(m: &mut Arena, start: i32, n: i32) -> i32 {
    let mut hits = 0;
    for i in start as usize..(start + n) as usize {
        let x = m[PX + i];
        let y = m[PY + i];
        for row in (y - 23) >> 6..=(y + 23) >> 6 {
            for col in (x - 23) >> 6..=(x + 23) >> 6 {
                let mut next = m[HEAD + (col + 512 * row) as usize] - 1;
                while next > i as i32 {
                    let j = next as usize;
                    let dx = x - m[PX + j];
                    let dy = y - m[PY + j];
                    let rr = dx * dx + dy * dy;
                    if rr < 576 {
                        let u = if rr == 0 { 6 } else { dx * (576 - rr) / 1024 };
                        let v = dy * (576 - rr) / 1024;
                        m[FX + i] += u;
                        m[FX + j] -= u;
                        m[FY + i] += v;
                        m[FY + j] -= v;
                        hits += 1;
                    }
                    next = m[CHAIN + j] - 1;
                }
            }
        }
    }
    hits
}

fn axis(p: i32, v: i32, f: i32, target: i32, max: i32) -> (i32, i32) {
    let speed = (v * 7 / 8 + f + if p < target { 2 } else { -2 }).clamp(-16, 16);
    let pos = (p + speed).clamp(64, max);
    (pos, if pos == p + speed { speed } else { -speed })
}

#[no_mangle]
pub extern "C" fn rust_integrate(m: &mut Arena, start: i32, n: i32, tx: i32, ty: i32) -> i32 {
    for i in start as usize..(start + n) as usize {
        (m[PX + i], m[VX + i]) = axis(m[PX + i], m[VX + i], m[FX + i], tx, 32703);
        (m[PY + i], m[VY + i]) = axis(m[PY + i], m[VY + i], m[FY + i], ty, 16319);
    }
    start + n
}

fn lattice(x: i32, z: i32, seed: i32) -> i32 {
    let v = x.wrapping_mul(374761393).wrapping_add(z.wrapping_mul(668265263)) ^ seed;
    ((v ^ (v >> 13)).wrapping_mul(1274126177) >> 12) & 255
}

fn sample(x: i32, z: i32, seed: i32) -> i32 {
    let (i, j, a, b) = (x >> 5, z >> 5, x & 31, z & 31);
    let row = |z| lattice(i, z, seed) * (32 - a) + lattice(i + 1, z, seed) * a;
    (row(j) * (32 - b) + row(j + 1) * b) / 1024
}

#[no_mangle]
pub extern "C" fn rust_terrain(m: &mut Arena, start: i32, seed: i32) -> i32 {
    for i in start..start + 128 {
        let (x, z) = (i & 127, i >> 7);
        m[HEIGHT + i as usize] = 8 + sample(x, z, seed) / 8
            + sample(x * 3, z * 3, seed + 17) / 16 + sample(x * 9, z * 9, seed + 23) / 32;
    }
    start + 128
}

#[no_mangle]
pub extern "C" fn rust_blocks(m: &mut Arena, start: i32) -> i32 {
    for i in start as usize..start as usize + 64 {
        let h = m[HEIGHT + i] as usize;
        let base = VOX + i * 64;
        let col = &mut m[base..base + 64];
        col[..h - 3].fill(1);
        col[h - 3..h].fill(2);
        col[h] = if h >= 42 { 5 } else if h <= 29 { 2 } else { 3 };
        if h < 29 {
            col[h + 1..30].fill(4);
        }
        col[h.max(29) + 1..].fill(0);
    }
    (start + 64) * 64
}
