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
