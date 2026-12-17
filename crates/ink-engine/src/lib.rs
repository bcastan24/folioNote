use std::alloc::{alloc as std_alloc, dealloc as std_dealloc, Layout};
use std::f32::consts::FRAC_PI_4;

/// Allocate a byte buffer in WASM linear memory for JS <-> Rust data exchange.
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    if len == 0 {
        return std::ptr::null_mut();
    }
    let layout = Layout::from_size_align(len, 4).expect("valid layout");
    unsafe { std_alloc(layout) }
}

/// Free a previously allocated byte buffer.
#[no_mangle]
pub extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    if ptr.is_null() || len == 0 {
        return;
    }
    let layout = Layout::from_size_align(len, 4).expect("valid layout");
    unsafe { std_dealloc(ptr, layout) }
}

#[derive(Clone, Copy, Debug)]
struct RawPoint {
    x: f32,
    y: f32,
    pressure: f32,
    tilt_x: f32,
}

fn catmull_rom(p0: f32, p1: f32, p2: f32, p3: f32, t: f32) -> f32 {
    let t2 = t * t;
    let t3 = t2 * t;
    0.5 * ((2.0 * p1)
        + (-p0 + p2) * t
        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3)
}

fn read_points(ptr: *const f32, count: usize) -> Vec<RawPoint> {
    let slice = unsafe { std::slice::from_raw_parts(ptr, count * 4) };
    let mut pts = Vec::with_capacity(count);
    for i in 0..count {
        let base = i * 4;
        pts.push(RawPoint {
            x: slice[base],
            y: slice[base + 1],
            pressure: slice[base + 2].clamp(0.1, 1.0),
            tilt_x: slice[base + 3],
        });
    }
    pts
}

/// Smooth a raw pointer stroke via Catmull-Rom subdivision and emit ribbon
/// edge pairs `[lx, ly, rx, ry]` into `out_ptr`.
/// `tool_mode`: 0 = round pressure pen, 1 = calligraphy angle-modulated pen.
/// Returns the number of ribbon pairs written.
#[no_mangle]
pub extern "C" fn smooth_stroke(
    in_ptr: *const f32,
    point_count: usize,
    base_width: f32,
    tool_mode: u32,
    out_ptr: *mut f32,
    max_out_pairs: usize,
) -> usize {
    if in_ptr.is_null() || out_ptr.is_null() || point_count == 0 || max_out_pairs == 0 {
        return 0;
    }

    let raw = read_points(in_ptr, point_count);
    let mut smooth = Vec::with_capacity(point_count * 4);

    if raw.len() == 1 {
        smooth.push(raw[0]);
    } else if raw.len() == 2 {
        let steps = 4;
        for s in 0..=steps {
            let t = s as f32 / steps as f32;
            smooth.push(RawPoint {
                x: raw[0].x + (raw[1].x - raw[0].x) * t,
                y: raw[0].y + (raw[1].y - raw[0].y) * t,
                pressure: raw[0].pressure + (raw[1].pressure - raw[0].pressure) * t,
                tilt_x: raw[0].tilt_x + (raw[1].tilt_x - raw[0].tilt_x) * t,
            });
        }
    } else {
        let steps = 4;
        for i in 0..(raw.len() - 1) {
            let p0 = raw[if i == 0 { 0 } else { i - 1 }];
            let p1 = raw[i];
            let p2 = raw[i + 1];
            let p3 = raw[if i + 2 >= raw.len() { raw.len() - 1 } else { i + 2 }];
            let start_s = if i == 0 { 0 } else { 1 };
            for s in start_s..=steps {
                let t = s as f32 / steps as f32;
                smooth.push(RawPoint {
                    x: catmull_rom(p0.x, p1.x, p2.x, p3.x, t),
                    y: catmull_rom(p0.y, p1.y, p2.y, p3.y, t),
                    pressure: catmull_rom(p0.pressure, p1.pressure, p2.pressure, p3.pressure, t)
                        .clamp(0.15, 1.0),
                    tilt_x: p1.tilt_x + (p2.tilt_x - p1.tilt_x) * t,
                });
            }
        }
    }

    let out_count = smooth.len().min(max_out_pairs);
    let out = unsafe { std::slice::from_raw_parts_mut(out_ptr, out_count * 4) };

    for i in 0..out_count {
        let p = smooth[i];
        let (dx, dy) = if out_count == 1 {
            (1.0_f32, 0.0_f32)
        } else if i == 0 {
            (smooth[1].x - p.x, smooth[1].y - p.y)
        } else if i == out_count - 1 {
            (p.x - smooth[i - 1].x, p.y - smooth[i - 1].y)
        } else {
            (smooth[i + 1].x - smooth[i - 1].x, smooth[i + 1].y - smooth[i - 1].y)
        };

        let len = (dx * dx + dy * dy).sqrt().max(0.0001);
        let nx = -dy / len;
        let ny = dx / len;

        let half_w = if tool_mode == 1 {
            // Calligraphy nib fixed at ~45 deg + slight tilt influence
            let nib_angle = FRAC_PI_4 + (p.tilt_x * 0.01);
            let stroke_angle = dy.atan2(dx);
            let angle_factor = (stroke_angle - nib_angle).sin().abs();
            (base_width * (0.28 + 0.95 * angle_factor) * (0.65 + 0.35 * p.pressure)) * 0.5
        } else {
            (base_width * (0.45 + 0.65 * p.pressure)) * 0.5
        };

        let base = i * 4;
        out[base] = p.x + nx * half_w;
        out[base + 1] = p.y + ny * half_w;
        out[base + 2] = p.x - nx * half_w;
        out[base + 3] = p.y - ny * half_w;
    }

    out_count
}

/// Compute `[min_x, min_y, max_x, max_y]` bounding box for a stroke.
#[no_mangle]
pub extern "C" fn compute_bbox(in_ptr: *const f32, point_count: usize, out_ptr: *mut f32) {
    if in_ptr.is_null() || out_ptr.is_null() || point_count == 0 {
        return;
    }
    let pts = read_points(in_ptr, point_count);
    let mut min_x = pts[0].x;
    let mut min_y = pts[0].y;
    let mut max_x = pts[0].x;
    let mut max_y = pts[0].y;
    for p in pts.iter().skip(1) {
        if p.x < min_x { min_x = p.x; }
        if p.y < min_y { min_y = p.y; }
        if p.x > max_x { max_x = p.x; }
        if p.y > max_y { max_y = p.y; }
    }
    let out = unsafe { std::slice::from_raw_parts_mut(out_ptr, 4) };
    out[0] = min_x;
    out[1] = min_y;
    out[2] = max_x;
    out[3] = max_y;
}

/// Returns 1 if `(px, py)` is within `radius` of any segment in the stroke.
#[no_mangle]
pub extern "C" fn hit_test_point(
    in_ptr: *const f32,
    point_count: usize,
    px: f32,
    py: f32,
    radius: f32,
) -> u32 {
    if in_ptr.is_null() || point_count == 0 {
        return 0;
    }
    let pts = read_points(in_ptr, point_count);
    let r2 = radius * radius;
    if pts.len() == 1 {
        let dx = px - pts[0].x;
        let dy = py - pts[0].y;
        return if dx * dx + dy * dy <= r2 { 1 } else { 0 };
    }
    for w in pts.windows(2) {
        let ax = w[0].x;
        let ay = w[0].y;
        let bx = w[1].x;
        let by = w[1].y;
        let abx = bx - ax;
        let aby = by - ay;
        let ab_len2 = abx * abx + aby * aby;
        let t = if ab_len2 <= 0.0001 {
            0.0
        } else {
            (((px - ax) * abx + (py - ay) * aby) / ab_len2).clamp(0.0, 1.0)
        };
        let cx = ax + t * abx;
        let cy = ay + t * aby;
        let dx = px - cx;
        let dy = py - cy;
        if dx * dx + dy * dy <= r2 {
            return 1;
        }
    }
    0
}

/// Ray-casting point-in-polygon check for lasso selection.
/// `poly_ptr` holds `[x0, y0, x1, y1, ...]` (`poly_count` vertices).
#[no_mangle]
pub extern "C" fn point_in_polygon(
    poly_ptr: *const f32,
    poly_count: usize,
    px: f32,
    py: f32,
) -> u32 {
    if poly_ptr.is_null() || poly_count < 3 {
        return 0;
    }
    let poly = unsafe { std::slice::from_raw_parts(poly_ptr, poly_count * 2) };
    let mut inside = false;
    let mut j = poly_count - 1;
    for i in 0..poly_count {
        let xi = poly[i * 2];
        let yi = poly[i * 2 + 1];
        let xj = poly[j * 2];
        let yj = poly[j * 2 + 1];
        let intersect = ((yi > py) != (yj > py))
            && (px < (xj - xi) * (py - yi) / ((yj - yi) + 1e-9) + xi);
        if intersect {
            inside = !inside;
        }
        j = i;
    }
    if inside { 1 } else { 0 }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_smooth_and_hit_test() {
        let pts: Vec<f32> = vec![
            0.0, 0.0, 0.5, 0.0,
            10.0, 10.0, 0.8, 0.0,
            20.0, 5.0, 0.6, 0.0,
        ];
        let mut out = vec![0.0_f32; 64 * 4];
        let count = smooth_stroke(pts.as_ptr(), 3, 4.0, 0, out.as_mut_ptr(), 64);
        assert!(count >= 3);
        assert_eq!(hit_test_point(pts.as_ptr(), 3, 5.0, 5.0, 3.0), 1);
        assert_eq!(hit_test_point(pts.as_ptr(), 3, 100.0, 100.0, 3.0), 0);
    }

    #[test]
    fn test_lasso_polygon() {
        let square: Vec<f32> = vec![0.0, 0.0, 10.0, 0.0, 10.0, 10.0, 0.0, 10.0];
        assert_eq!(point_in_polygon(square.as_ptr(), 4, 5.0, 5.0), 1);
        assert_eq!(point_in_polygon(square.as_ptr(), 4, 15.0, 5.0), 0);
    }
}
