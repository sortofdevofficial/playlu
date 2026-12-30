// Bonkly particle simulation in Rust, compiled to WebAssembly.
// No wasm-bindgen: the page gets pointers into this module's memory and calls step(dt).
// Same math as the old JavaScript stepPts, with the same 220 particle slots.
use core::ptr::addr_of_mut;

pub const PTN: usize = 220;

static mut POS: [f32; PTN * 3] = [0.0; PTN * 3]; // x, y, z
static mut VEL: [f32; PTN * 3] = [0.0; PTN * 3]; // vx, vy, vz
static mut COL: [f32; PTN * 3] = [0.0; PTN * 3]; // r, g, b
static mut SZ: [f32; PTN] = [0.0; PTN];
static mut AL: [f32; PTN] = [0.0; PTN];
static mut LF: [f32; PTN] = [0.0; PTN]; // life left
static mut ML: [f32; PTN] = [0.0; PTN]; // max life
static mut GV: [f32; PTN] = [0.0; PTN]; // gravity

macro_rules! ptr {
    ($a:ident) => {
        addr_of_mut!($a) as *mut f32
    };
}

#[no_mangle]
pub extern "C" fn ptn() -> usize {
    PTN
}
#[no_mangle]
pub extern "C" fn pos_ptr() -> *mut f32 {
    ptr!(POS)
}
#[no_mangle]
pub extern "C" fn vel_ptr() -> *mut f32 {
    ptr!(VEL)
}
#[no_mangle]
pub extern "C" fn col_ptr() -> *mut f32 {
    ptr!(COL)
}
#[no_mangle]
pub extern "C" fn sz_ptr() -> *mut f32 {
    ptr!(SZ)
}
#[no_mangle]
pub extern "C" fn al_ptr() -> *mut f32 {
    ptr!(AL)
}
#[no_mangle]
pub extern "C" fn lf_ptr() -> *mut f32 {
    ptr!(LF)
}
#[no_mangle]
pub extern "C" fn ml_ptr() -> *mut f32 {
    ptr!(ML)
}
#[no_mangle]
pub extern "C" fn gv_ptr() -> *mut f32 {
    ptr!(GV)
}

// Move all live particles by dt seconds. Returns 1 if any particle is alive, else 0.
#[no_mangle]
pub extern "C" fn step(dt: f32) -> u32 {
    unsafe {
        let pos = ptr!(POS);
        let vel = ptr!(VEL);
        let al = ptr!(AL);
        let lf = ptr!(LF);
        let ml = ptr!(ML);
        let gv = ptr!(GV);
        let mut any = 0u32;
        let dg = 0.12f32.powf(dt);
        for i in 0..PTN {
            if *lf.add(i) <= 0.0 {
                continue;
            }
            any = 1;
            *lf.add(i) -= dt;
            if *lf.add(i) <= 0.0 {
                *al.add(i) = 0.0;
                *pos.add(i * 3 + 1) = -999.0;
                continue;
            }
            *vel.add(i * 3 + 1) -= *gv.add(i) * dt;
            *vel.add(i * 3) *= dg;
            *vel.add(i * 3 + 2) *= dg;
            *pos.add(i * 3) += *vel.add(i * 3) * dt;
            *pos.add(i * 3 + 1) += *vel.add(i * 3 + 1) * dt;
            *pos.add(i * 3 + 2) += *vel.add(i * 3 + 2) * dt;
            let a = *lf.add(i) / *ml.add(i) * 1.6;
            *al.add(i) = if a > 1.0 { 1.0 } else { a };
        }
        any
    }
}

// Terrain height grid: (S+1) x (S+1) floats, copied from the page once at load.
// Same numbers as the JS terrain grid: R = 210, S = 72.
pub const S: i32 = 72;
pub const R: f32 = 210.0;
const GN: usize = ((S + 1) * (S + 1)) as usize;
static mut HG: [f32; GN] = [0.0; GN];

#[no_mangle]
pub extern "C" fn hg_ptr() -> *mut f32 {
    ptr!(HG)
}

// Ground height at x, z: bilinear sample of the height grid.
#[no_mangle]
pub extern "C" fn gy(x: f32, z: f32) -> f32 {
    unsafe {
        let hg = ptr!(HG);
        let sf = S as f32;
        let gx = ((x + R) / (R * 2.0) * sf).clamp(0.0, sf - 1e-4);
        let gz = ((z + R) / (R * 2.0) * sf).clamp(0.0, sf - 1e-4);
        let ix = gx as i32;
        let iz = gz as i32;
        let fx = gx - ix as f32;
        let fz = gz - iz as f32;
        let i = (iz * (S + 1) + ix) as usize;
        let st = (S + 1) as usize;
        *hg.add(i) * (1.0 - fx) * (1.0 - fz)
            + *hg.add(i + 1) * fx * (1.0 - fz)
            + *hg.add(i + st) * (1.0 - fx) * fz
            + *hg.add(i + st + 1) * fx * fz
    }
}

// ---- Funny animation math in Rust ----
// One 16-float output buffer. anim(kind, t, ph, spd, mv) fills it; JS reads the floats.
// kind 0 blobby, 1 loggy, 2 golem, 3 player. mv for player: 0 idle, 1 move, 2 air up, 3 air down, 4 land.
static mut ANIM: [f32; 16] = [0.0; 16];

#[no_mangle]
pub extern "C" fn anim_ptr() -> *mut f32 {
    ptr!(ANIM)
}

#[inline]
fn sc(x: f32) -> f32 {
    x.sin()
}
#[inline]
fn cc(x: f32) -> f32 {
    x.cos()
}

#[no_mangle]
pub extern "C" fn anim(kind: u32, t: f32, ph: f32, spd: f32, mv: u32) {
    unsafe {
        let o = ptr!(ANIM);
        let mut i = 0;
        while i < 16 {
            *o.add(i) = 0.0;
            i += 1;
        }
        match kind {
            // Blobby: bouncy squash and stretch, wobbly head, flapping tongue.
            0 => {
                let hp = (sc(t) * 0.5 + 0.5).max(0.0);
                let sq = 1.0 + cc(t) * 0.28;
                *o.add(0) = 0.58 + hp * 0.42;
                *o.add(1) = sq;
                *o.add(2) = 1.0 / sq.sqrt();
                *o.add(3) = sc(ph * 1.9) * 0.3;
                *o.add(4) = cc(ph * 2.7) * 0.12;
                *o.add(5) = 0.55 + sc(ph * 5.1) * 0.34;
                *o.add(6) = 0.35 + hp * 0.25;
            }
            // Loggy: bumpy roll, rocking face, tongue that flaps and swings.
            1 => {
                let bounce = sc(t * 6.0).abs();
                *o.add(0) = 0.45 + 0.06 * bounce;
                *o.add(1) = sc(t * 2.2) * 0.07;
                *o.add(2) = 1.15 + sc(t * 9.0) * 0.22 + sc(t * 3.3) * 0.12;
                *o.add(3) = sc(t * 5.3) * 0.22;
                *o.add(4) = spd * 0.16;
            }
            // Golem: heavy stomp, swaying body, swinging arms, pulsing glow, wagging tongue.
            2 => {
                let w = sc(t * 6.2);
                let c = cc(t * 6.2);
                let br = sc(t * 3.0) * 0.05;
                *o.add(0) = c.abs() * 0.2;
                *o.add(1) = w * 0.08;
                *o.add(2) = -w * 0.12 + br;
                *o.add(3) = w * 0.78;
                *o.add(4) = -w * 0.78;
                *o.add(5) = -w * 0.62;
                *o.add(6) = w * 0.62;
                *o.add(7) = 2.4 + sc(t * 7.0) * 0.9;
                *o.add(8) = 1.25 + sc(t * 7.5) * 0.2;
                *o.add(9) = sc(t * 5.1) * 0.16;
            }
            // Player skeleton.
            3 => {
                let wv = sc(ph * 0.65);
                if mv == 1 {
                    let s = sc(t * 6.0);
                    let c = cc(t * 6.0);
                    *o.add(0) = 0.86 + s.abs() * 0.05;
                    *o.add(1) = 0.1 + c.abs() * 0.035;
                    *o.add(2) = s * 0.06 + wv * 0.02;
                    *o.add(3) = s * 0.62;
                    *o.add(4) = -s * 0.62;
                    *o.add(5) = (-c * 0.72).max(0.0);
                    *o.add(6) = (c * 0.72).max(0.0);
                    *o.add(7) = -s * 0.65;
                    *o.add(8) = s * 0.65;
                } else if mv == 2 || mv == 3 {
                    let u = mv == 2;
                    let fl = sc(t * 9.0) * 0.12;
                    *o.add(0) = 0.86;
                    *o.add(1) = if u { 0.18 } else { -0.1 };
                    *o.add(2) = wv * 0.08;
                    *o.add(3) = if u { -0.65 } else { -0.18 };
                    *o.add(4) = if u { -0.42 } else { 0.1 };
                    *o.add(5) = if u { 1.0 } else { 0.25 };
                    *o.add(6) = if u { 0.72 } else { 0.18 };
                    *o.add(7) = (if u { -1.95 } else { -0.9 }) + fl;
                    *o.add(8) = (if u { -1.7 } else { -0.75 }) - fl;
                } else if mv == 4 {
                    *o.add(0) = 0.76;
                    *o.add(1) = 0.18;
                    *o.add(3) = -0.28;
                    *o.add(4) = -0.28;
                    *o.add(5) = 0.62;
                    *o.add(6) = 0.62;
                    *o.add(7) = -0.35;
                    *o.add(8) = -0.35;
                } else {
                    *o.add(0) = 0.86 + wv.abs() * 0.02;
                    *o.add(1) = 0.02 * cc(ph * 0.4);
                    *o.add(2) = wv * 0.045;
                    *o.add(7) = wv * 0.08;
                    *o.add(8) = -wv * 0.08;
                }
            }
            _ => {}
        }
    }
}
