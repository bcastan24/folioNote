use std::alloc::{alloc as std_alloc, dealloc as std_dealloc, Layout};
use std::f32::consts::{FRAC_PI_4, PI};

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

fn write_points(out_ptr: *mut f32, pts: &[RawPoint]) -> usize {
    let out = unsafe { std::slice::from_raw_parts_mut(out_ptr, pts.len() * 4) };
    for (i, p) in pts.iter().enumerate() {
        let base = i * 4;
        out[base] = p.x;
        out[base + 1] = p.y;
        out[base + 2] = p.pressure;
        out[base + 3] = p.tilt_x;
    }
    pts.len()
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

/// Decimate dense 120–240Hz stylus streams by keeping points separated by at least `min_dist`
/// while always preserving the start and end points.
#[no_mangle]
pub extern "C" fn decimate_stroke(
    in_ptr: *const f32,
    point_count: usize,
    min_dist: f32,
    out_ptr: *mut f32,
    max_out: usize,
) -> usize {
    if in_ptr.is_null() || out_ptr.is_null() || point_count == 0 || max_out == 0 {
        return 0;
    }
    let pts = read_points(in_ptr, point_count);
    if pts.len() <= 2 {
        let take = pts.len().min(max_out);
        return write_points(out_ptr, &pts[..take]);
    }
    let d2 = min_dist * min_dist;
    let mut kept = Vec::with_capacity(pts.len().min(max_out));
    kept.push(pts[0]);
    let mut last = pts[0];
    for i in 1..(pts.len() - 1) {
        if kept.len() + 1 >= max_out {
            break;
        }
        let p = pts[i];
        let dx = p.x - last.x;
        let dy = p.y - last.y;
        if dx * dx + dy * dy >= d2 {
            kept.push(p);
            last = p;
        }
    }
    kept.push(pts[pts.len() - 1]);
    write_points(out_ptr, &kept)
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

/// Cleanly splits a stroke into sub-strokes outside the eraser circle `(px, py, radius)`.
/// `out_ptr` receives packed points `[x, y, pressure, tilt_x]`, and `slice_meta_ptr`
/// receives `[start_point_idx, point_len]` u32 pairs. Returns number of slices written.
#[no_mangle]
pub extern "C" fn split_stroke_at_eraser(
    in_ptr: *const f32,
    point_count: usize,
    px: f32,
    py: f32,
    radius: f32,
    out_ptr: *mut f32,
    max_out_points: usize,
    slice_meta_ptr: *mut u32,
    max_slices: usize,
) -> usize {
    if in_ptr.is_null()
        || out_ptr.is_null()
        || slice_meta_ptr.is_null()
        || point_count == 0
        || max_out_points == 0
        || max_slices == 0
    {
        return 0;
    }

    let pts = read_points(in_ptr, point_count);
    let r2 = radius * radius;
    let mut slices: Vec<Vec<RawPoint>> = Vec::new();
    let mut current: Vec<RawPoint> = Vec::new();

    for p in pts {
        let dx = p.x - px;
        let dy = p.y - py;
        if dx * dx + dy * dy > r2 {
            current.push(p);
        } else if !current.is_empty() {
            if current.len() >= 2 {
                slices.push(current);
            }
            current = Vec::new();
        }
    }
    if current.len() >= 2 {
        slices.push(current);
    }

    let mut written_points = 0usize;
    let mut written_slices = 0usize;
    let out_buf = unsafe { std::slice::from_raw_parts_mut(out_ptr, max_out_points * 4) };
    let meta_buf = unsafe { std::slice::from_raw_parts_mut(slice_meta_ptr, max_slices * 2) };

    for slice in slices {
        if written_slices >= max_slices || written_points + slice.len() > max_out_points {
            break;
        }
        let start = written_points;
        for p in &slice {
            let b = written_points * 4;
            out_buf[b] = p.x;
            out_buf[b + 1] = p.y;
            out_buf[b + 2] = p.pressure;
            out_buf[b + 3] = p.tilt_x;
            written_points += 1;
        }
        meta_buf[written_slices * 2] = start as u32;
        meta_buf[written_slices * 2 + 1] = slice.len() as u32;
        written_slices += 1;
    }

    written_slices
}

/// Ray-casting point-in-polygon check for lasso selection.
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

/// Recognizes basic geometric shapes from a freehand stroke and writes snapped points.
/// Returns `out_count` (0 if not snapped to a clean line/rectangle/ellipse).
/// `shape_kind_ptr` receives: 1 = line, 2 = rectangle, 3 = ellipse.
#[no_mangle]
pub extern "C" fn detect_and_snap_shape(
    in_ptr: *const f32,
    point_count: usize,
    out_ptr: *mut f32,
    max_out: usize,
    shape_kind_ptr: *mut u32,
) -> usize {
    if in_ptr.is_null() || out_ptr.is_null() || shape_kind_ptr.is_null() || point_count < 4 {
        return 0;
    }
    let pts = read_points(in_ptr, point_count);
    let mut path_len = 0.0_f32;
    let mut min_x = pts[0].x;
    let mut min_y = pts[0].y;
    let mut max_x = pts[0].x;
    let mut max_y = pts[0].y;
    for i in 1..pts.len() {
        let dx = pts[i].x - pts[i - 1].x;
        let dy = pts[i].y - pts[i - 1].y;
        path_len += (dx * dx + dy * dy).sqrt();
        if pts[i].x < min_x { min_x = pts[i].x; }
        if pts[i].y < min_y { min_y = pts[i].y; }
        if pts[i].x > max_x { max_x = pts[i].x; }
        if pts[i].y > max_y { max_y = pts[i].y; }
    }
    if path_len < 20.0 {
        return 0;
    }

    let first = pts[0];
    let last = pts[pts.len() - 1];
    let chord = ((last.x - first.x).powi(2) + (last.y - first.y).powi(2)).sqrt();
    let avg_p = pts.iter().map(|p| p.pressure).sum::<f32>() / pts.len() as f32;

    // 1. Straight line check
    if chord > 18.0 && path_len / chord < 1.12 {
        let snapped = [
            RawPoint { x: first.x, y: first.y, pressure: avg_p, tilt_x: 0.0 },
            RawPoint { x: last.x, y: last.y, pressure: avg_p, tilt_x: 0.0 },
        ];
        if max_out >= 2 {
            unsafe { *shape_kind_ptr = 1; }
            return write_points(out_ptr, &snapped);
        }
    }

    // Closed shape checks (start and end within 30% of bounding box diagonal)
    let w = (max_x - min_x).max(1.0);
    let h = (max_y - min_y).max(1.0);
    let diag = (w * w + h * h).sqrt();
    if chord <= diag * 0.35 && w > 18.0 && h > 18.0 {
        let cx = (min_x + max_x) * 0.5;
        let cy = (min_y + max_y) * 0.5;
        let rx = w * 0.5;
        let ry = h * 0.5;

        // Measure normalized ellipse residual vs rectangle residual
        let mut ellipse_err = 0.0_f32;
        let mut rect_err = 0.0_f32;
        for p in &pts {
            let nx = (p.x - cx) / rx;
            let ny = (p.y - cy) / ry;
            let er = ((nx * nx + ny * ny).sqrt() - 1.0).abs();
            ellipse_err += er;

            let dx_edge = (p.x - min_x).abs().min((p.x - max_x).abs()) / rx;
            let dy_edge = (p.y - min_y).abs().min((p.y - max_y).abs()) / ry;
            rect_err += dx_edge.min(dy_edge);
        }
        ellipse_err /= pts.len() as f32;
        rect_err /= pts.len() as f32;

        if ellipse_err < rect_err && ellipse_err < 0.25 && max_out >= 33 {
            let mut circle = Vec::with_capacity(33);
            for i in 0..=32 {
                let theta = (i as f32 / 32.0) * 2.0 * PI;
                circle.push(RawPoint {
                    x: cx + rx * theta.cos(),
                    y: cy + ry * theta.sin(),
                    pressure: avg_p,
                    tilt_x: 0.0,
                });
            }
            unsafe { *shape_kind_ptr = 3; }
            return write_points(out_ptr, &circle);
        }

        if rect_err < 0.25 && max_out >= 5 {
            let rect = [
                RawPoint { x: min_x, y: min_y, pressure: avg_p, tilt_x: 0.0 },
                RawPoint { x: max_x, y: min_y, pressure: avg_p, tilt_x: 0.0 },
                RawPoint { x: max_x, y: max_y, pressure: avg_p, tilt_x: 0.0 },
                RawPoint { x: min_x, y: max_y, pressure: avg_p, tilt_x: 0.0 },
                RawPoint { x: min_x, y: min_y, pressure: avg_p, tilt_x: 0.0 },
            ];
            unsafe { *shape_kind_ptr = 2; }
            return write_points(out_ptr, &rect);
        }
    }

    0
}

/// Snap `(px, py)` onto the ruler's top edge passing near `(rx, ry)` rotated by `angle_deg`.
/// Returns 1 if within `max_dist`, writing `[sx, sy]` to `out_xy`.
#[no_mangle]
pub extern "C" fn snap_to_ruler(
    px: f32,
    py: f32,
    rx: f32,
    ry: f32,
    angle_deg: f32,
    max_dist: f32,
    out_xy: *mut f32,
) -> u32 {
    if out_xy.is_null() {
        return 0;
    }
    let rad = angle_deg * (PI / 180.0);
    let ux = rad.cos();
    let uy = rad.sin();
    // Normal pointing toward top edge of 48px tall ruler (-24px)
    let edge_x = rx + uy * 24.0;
    let edge_y = ry - ux * 24.0;

    let vx = px - edge_x;
    let vy = py - edge_y;
    let along = vx * ux + vy * uy;
    let proj_x = edge_x + along * ux;
    let proj_y = edge_y + along * uy;
    let dist = ((px - proj_x).powi(2) + (py - proj_y).powi(2)).sqrt();

    if dist <= max_dist && along.abs() <= 230.0 {
        let out = unsafe { std::slice::from_raw_parts_mut(out_xy, 2) };
        out[0] = proj_x;
        out[1] = proj_y;
        1
    } else {
        0
    }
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

    #[test]
    fn test_split_stroke_at_eraser() {
        let pts: Vec<f32> = vec![
            0.0, 0.0, 0.5, 0.0,
            10.0, 0.0, 0.5, 0.0,
            20.0, 0.0, 0.5, 0.0,
            30.0, 0.0, 0.5, 0.0,
            40.0, 0.0, 0.5, 0.0,
        ];
        let mut out = vec![0.0_f32; 32 * 4];
        let mut meta = vec![0_u32; 16];
        let slices = split_stroke_at_eraser(
            pts.as_ptr(),
            5,
            20.0,
            0.0,
            5.0,
            out.as_mut_ptr(),
            32,
            meta.as_mut_ptr(),
            8,
        );
        assert_eq!(slices, 2);
        assert_eq!(meta[0], 0);
        assert_eq!(meta[1], 2);
        assert_eq!(meta[2], 2);
        assert_eq!(meta[3], 2);
    }

    #[test]
    fn test_detect_line_and_ruler_snap() {
        let line: Vec<f32> = vec![
            0.0, 0.0, 0.5, 0.0,
            25.0, 0.5, 0.5, 0.0,
            50.0, 0.0, 0.5, 0.0,
            75.0, -0.5, 0.5, 0.0,
            100.0, 0.0, 0.5, 0.0,
        ];
        let mut out = vec![0.0_f32; 64 * 4];
        let mut kind = 0_u32;
        let count = detect_and_snap_shape(line.as_ptr(), 5, out.as_mut_ptr(), 64, &mut kind);
        assert_eq!(kind, 1);
        assert_eq!(count, 2);

        let mut xy = [0.0_f32; 2];
        let snapped = snap_to_ruler(100.0, 78.0, 100.0, 100.0, 0.0, 12.0, xy.as_mut_ptr());
        assert_eq!(snapped, 1);
        assert!((xy[1] - 76.0).abs() < 0.01);
    }
}
