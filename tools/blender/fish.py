"""Procedural Blender 5.x builders for five sea creature species:
  - ca-ngu  (Cá ngừ / Tuna)
  - muc-ong (Mực ống / Squid)
  - ca-noc  (Cá nóc / Pufferfish)
  - ca-duoi (Cá đuối / Stingray)
  - ca-kiem (Cá kiếm / Swordfish)

Built in a NEW scene (`SeaCreatures`) without touching any user scene or calling `lib.reset()`.
Each creature is extracted and written with `sea_import.extract` + `sea_import.write_glb`,
satisfying `src/ocean/glb-parts.ts`, `tests/fish-models.test.mjs` and `tests/assets-manifest.test.mjs`:
  - root `fish`, children `body` (mesh with baked COLOR_0) and `hook` (empty on +X side)
  - nose toward +X, up +Y (glTF), centred on origin, longest side = 1.0
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import sea_import  # noqa: E402

SCENE_NAME = "SeaCreatures"
PREVIEW_SCENE_NAME = "SeaCreaturesPreview"

SPECIES_ORDER = ("ca-ngu", "muc-ong", "ca-noc", "ca-duoi", "ca-kiem")


# ---------------------------------------------------------------------------
# Colour & material helpers (sRGB -> linear for Principled BSDF; sea_import
# converts back to sRGB when baking COLOR_0)
# ---------------------------------------------------------------------------
def _srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def _rgb(hexint):
    return (
        ((hexint >> 16) & 255) / 255.0,
        ((hexint >> 8) & 255) / 255.0,
        (hexint & 255) / 255.0,
    )


def _mat(name, hexint, rough=0.45):
    full = f"fish_{name}"
    m = bpy.data.materials.get(full)
    if m is None:
        m = bpy.data.materials.new(full)
        m.use_nodes = True
    r, g, b = _rgb(hexint)
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (
        _srgb_to_lin(r),
        _srgb_to_lin(g),
        _srgb_to_lin(b),
        1.0,
    )
    bsdf.inputs["Roughness"].default_value = rough
    return m


def _smooth(obj):
    for p in obj.data.polygons:
        p.use_smooth = True


def _link_obj(name, mesh, col, parent=None, mat=None):
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    if mat is not None:
        obj.data.materials.append(mat)
    _smooth(obj)
    return obj


def _clear_scene(name):
    old = bpy.data.scenes.get(name)
    sc = bpy.data.scenes.new(f"{name}__tmp")
    if old is not None:
        if bpy.context.window and bpy.context.window.scene == old:
            bpy.context.window.scene = sc
        for obj in list(old.objects):
            bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.scenes.remove(old)
    sc.name = name
    return sc


# ---------------------------------------------------------------------------
# Procedural bmesh geometry builders
# ---------------------------------------------------------------------------
def _loft_rings(name, rings, col, parent=None, mat=None, cap_front=True, cap_back=True):
    """Loft a list of closed 3D rings (each ring has the same number of points)."""
    bm = bmesh.new()
    bm_rings = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(bm_rings[0])
    for r0, r1 in zip(bm_rings, bm_rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    if cap_front and len(bm_rings[0]) >= 3:
        c = sum((v.co for v in bm_rings[0]), Vector()) / n
        cv = bm.verts.new(c)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((bm_rings[0][j], bm_rings[0][i], cv))
    if cap_back and len(bm_rings[-1]) >= 3:
        c = sum((v.co for v in bm_rings[-1]), Vector()) / n
        cv = bm.verts.new(c)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((bm_rings[-1][i], bm_rings[-1][j], cv))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return _link_obj(name, me, col, parent, mat)


def _oval_ring(x, yc, zc, ry, rz, segs=18, z_skew=0.0):
    pts = []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        cy, cz = math.cos(a), math.sin(a)
        # Optional slight pear/keel shaping
        y = yc + ry * cy * (1.0 + z_skew * cz)
        z = zc + rz * cz
        pts.append((x, y, z))
    return pts


def _fin_plate(name, outline_xz, thickness, col, parent=None, mat=None, y_offset=0.0, tilt_y=0.0):
    """Build a smooth double-sided vertical/tilted fin from a closed 2D (x, z) polygon."""
    bm = bmesh.new()
    n = len(outline_xz)
    cx = sum(p[0] for p in outline_xz) / n
    cz = sum(p[1] for p in outline_xz) / n
    left_v = []
    right_v = []
    edge_v = []
    for x, z in outline_xz:
        dy_tilt = (z - cz) * tilt_y
        edge_v.append(bm.verts.new((x, y_offset + dy_tilt, z)))
        # Inner ridge vertices slightly toward centroid for plump fin cross-section
        ix = x * 0.65 + cx * 0.35
        iz = z * 0.65 + cz * 0.35
        dy_i = (iz - cz) * tilt_y
        left_v.append(bm.verts.new((ix, y_offset + dy_i + thickness, iz)))
        right_v.append(bm.verts.new((ix, y_offset + dy_i - thickness, iz)))
    cl = bm.verts.new((cx, y_offset + thickness * 1.15, cz))
    cr = bm.verts.new((cx, y_offset - thickness * 1.15, cz))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((edge_v[i], edge_v[j], left_v[j], left_v[i]))
        bm.faces.new((left_v[i], left_v[j], cl))
        bm.faces.new((edge_v[j], edge_v[i], right_v[i], right_v[j]))
        bm.faces.new((right_v[j], right_v[i], cr))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return _link_obj(name, me, col, parent, mat)


def _wing_fin(name, outline_xy, thickness, col, parent=None, mat=None, z_offset=0.0, droop=0.0, side=1):
    """Build a smooth horizontal/angled pectoral or pelvic fin on one side (side=+1 or -1)."""
    bm = bmesh.new()
    n = len(outline_xy)
    cx = sum(p[0] for p in outline_xy) / n
    cy = sum(p[1] for p in outline_xy) / n
    top_v, bot_v, edge_v = [], [], []
    for x, y in outline_xy:
        sy = y * side
        dz = abs(y) * droop
        edge_v.append(bm.verts.new((x, sy, z_offset + dz)))
        ix = x * 0.65 + cx * 0.35
        iy = y * 0.65 + cy * 0.35
        idz = abs(iy) * droop
        top_v.append(bm.verts.new((ix, iy * side, z_offset + idz + thickness)))
        bot_v.append(bm.verts.new((ix, iy * side, z_offset + idz - thickness)))
    ct = bm.verts.new((cx, cy * side, z_offset + abs(cy) * droop + thickness * 1.15))
    cb = bm.verts.new((cx, cy * side, z_offset + abs(cy) * droop - thickness * 1.15))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((edge_v[i], edge_v[j], top_v[j], top_v[i]))
        bm.faces.new((top_v[i], top_v[j], ct))
        bm.faces.new((edge_v[j], edge_v[i], bot_v[i], bot_v[j]))
        bm.faces.new((bot_v[j], bot_v[i], cb))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return _link_obj(name, me, col, parent, mat)


def _sphere(name, loc, radius, col, parent=None, mat=None, scale=(1, 1, 1), segs=14, rings=10):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius)
    S = Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    T = Matrix.Translation(loc)
    bmesh.ops.transform(bm, matrix=T @ S, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return _link_obj(name, me, col, parent, mat)


def _cone(name, base_loc, tip_loc, radius, col, parent=None, mat=None, segs=6):
    bm = bmesh.new()
    a, b = Vector(base_loc), Vector(tip_loc)
    d = b - a
    length = d.length
    if length < 1e-6:
        bm.free()
        return None
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=radius,
        radius2=0.001,
        depth=length,
    )
    q = d.normalized().to_track_quat("Z", "Y")
    M = Matrix.Translation((a + b) * 0.5) @ q.to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return _link_obj(name, me, col, parent, mat)


def _tube(name, points, radii, col, parent=None, mat=None, segs=10):
    """Sweep a circular tube along a 3D polyline with per-point radii."""
    rings = []
    pts = [Vector(p) for p in points]
    for idx, (p, r) in enumerate(zip(pts, radii)):
        if idx == 0:
            t = (pts[1] - pts[0]).normalized()
        elif idx == len(pts) - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[idx + 1] - pts[idx - 1]).normalized()
        up = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((0, 1, 0))
        u = t.cross(up).normalized()
        v = t.cross(u).normalized()
        ring = []
        for k in range(segs):
            a = 2.0 * math.pi * k / segs
            ring.append(tuple(p + (u * math.cos(a) + v * math.sin(a)) * r))
        rings.append(ring)
    return _loft_rings(name, rings, col, parent, mat, cap_front=True, cap_back=True)


def _add_eye_pair(prefix, x, y, z, r_outer, col, parent, rim_hex=0xF5F7FA, iris_hex=0x161C24, squash_y=0.65):
    m_rim = _mat(f"{prefix}_eye_rim", rim_hex, rough=0.35)
    m_iris = _mat(f"{prefix}_eye_iris", iris_hex, rough=0.15)
    m_spec = _mat(f"{prefix}_eye_spec", 0xFFFFFF, rough=0.1)
    for side, tag in ((1, "L"), (-1, "R")):
        _sphere(
            f"{prefix}_eye_rim_{tag}",
            (x, y * side, z),
            r_outer,
            col,
            parent,
            m_rim,
            scale=(1.0, squash_y, 1.0),
            segs=14,
            rings=10,
        )
        _sphere(
            f"{prefix}_eye_iris_{tag}",
            (x + r_outer * 0.08, (y + r_outer * squash_y * 0.45) * side, z),
            r_outer * 0.74,
            col,
            parent,
            m_iris,
            scale=(1.0, squash_y * 0.88, 1.0),
            segs=14,
            rings=10,
        )
        _sphere(
            f"{prefix}_eye_spec_{tag}",
            (x + r_outer * 0.28, (y + r_outer * squash_y * 0.92) * side, z + r_outer * 0.26),
            r_outer * 0.16,
            col,
            parent,
            m_spec,
            scale=(1.0, squash_y, 1.0),
            segs=8,
            rings=6,
        )


def _mix(a, b, t):
    t = np.clip(t, 0.0, 1.0)[:, None]
    return a * (1.0 - t) + b * t


def _smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0 + 1e-9), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


# ---------------------------------------------------------------------------
# 1. Cá ngừ (ca-ngu) — high-craft sleek muscular tuna matching concept 1
# ---------------------------------------------------------------------------
def build_ca_ngu(col):
    root = bpy.data.objects.new("ca_ngu_root", None)
    col.objects.link(root)

    # Sleek muscular torpedo body tapering cleanly to a sharp snout & slim caudal peduncle
    stations = [
        (0.49, -0.008, 0.005, 0.006),
        (0.46, -0.005, 0.024, 0.029),
        (0.41, 0.000, 0.052, 0.066),
        (0.33, 0.006, 0.086, 0.110),
        (0.24, 0.010, 0.114, 0.146),
        (0.14, 0.011, 0.126, 0.162),
        (0.03, 0.010, 0.122, 0.156),
        (-0.08, 0.007, 0.100, 0.128),
        (-0.18, 0.004, 0.068, 0.086),
        (-0.27, 0.002, 0.036, 0.044),
        (-0.36, 0.001, 0.015, 0.018),
    ]
    rings = [_oval_ring(x, 0.0, zc, ry, rz, segs=24, z_skew=-0.06) for x, zc, ry, rz in stations]
    body = _loft_rings("ca_ngu_body", rings, col, root, mat=None)
    _add_subsurf(body, levels=2)

    m_navy = _mat("tuna_navy", 0x163672, rough=0.38)
    m_navy_mid = _mat("tuna_navy_mid", 0x284D8E, rough=0.40)
    m_gill = _mat("tuna_gill", 0x627FA6, rough=0.42)
    m_yellow = _mat("tuna_yellow", 0xFFD046, rough=0.38)
    m_mouth_in = _mat("tuna_mouth_in", 0x202632, rough=0.50)
    m_jaw = _mat("tuna_jaw", 0xCFDCEB, rough=0.40)

    # Crisp thin curved gill-plate arc flush on each cheek (matching concept 1!)
    for side, tag in ((1, "L"), (-1, "R")):
        gill_ctrl = [
            (0.215, side * 0.104, 0.055),
            (0.205, side * 0.112, 0.015),
            (0.215, side * 0.106, -0.032),
            (0.242, side * 0.088, -0.075),
            (0.278, side * 0.058, -0.098),
        ]
        _spline_tube(
            f"ca_ngu_gill_{tag}",
            gill_ctrl,
            lambda t: 0.0038 * math.sin(t * math.pi) + 0.0012,
            col,
            root,
            mat=m_gill,
            samples=16,
            segs=6,
            subd=0,
        )

    # Sculpted mouth cleft + crisp lower jaw lip at snout
    _sphere(
        "ca_ngu_mouth_in",
        (0.440, 0.0, -0.025),
        0.024,
        col,
        root,
        m_mouth_in,
        scale=(1.85, 1.25, 0.28),
        segs=14,
        rings=10,
    )
    _sphere(
        "ca_ngu_lower_jaw",
        (0.430, 0.0, -0.036),
        0.022,
        col,
        root,
        m_jaw,
        scale=(1.75, 1.22, 0.36),
        segs=14,
        rings=10,
    )

    # Glossy expressive eyes
    _add_eye_pair("ca_ngu", 0.348, 0.075, 0.018, 0.028, col, root, rim_hex=0xF7FAFE, iris_hex=0x141A24, squash_y=0.68)

    # 1st dorsal fin (sleek sharp swept triangle, seated snug in the back)
    _fin_plate(
        "ca_ngu_dorsal1",
        [
            (0.20, 0.135),
            (0.165, 0.215),
            (0.135, 0.275),
            (0.085, 0.222),
            (0.030, 0.180),
            (-0.025, 0.135),
        ],
        0.009,
        col,
        root,
        m_navy_mid,
    )

    # 2nd dorsal fin (sleek sharp curved sickle fin, seated snug in the back)
    _fin_plate(
        "ca_ngu_dorsal2",
        [
            (-0.035, 0.118),
            (-0.090, 0.200),
            (-0.145, 0.262),
            (-0.112, 0.165),
            (-0.105, 0.098),
        ],
        0.008,
        col,
        root,
        m_navy,
    )

    # Anal fin (sleek sharp curved sickle fin)
    _fin_plate(
        "ca_ngu_anal",
        [
            (-0.055, -0.098),
            (-0.105, -0.172),
            (-0.150, -0.225),
            (-0.118, -0.142),
            (-0.115, -0.080),
        ],
        0.008,
        col,
        root,
        m_navy_mid,
    )

    # 6 bright golden-yellow finlets along upper and lower tail peduncle
    for k in range(6):
        fx = -0.138 - k * 0.035
        t = k / 5.0
        fz_top = 0.098 * (1 - t) + 0.026 * t
        _fin_plate(
            f"ca_ngu_finlet_t{k}",
            [(fx + 0.015, fz_top - 0.014), (fx - 0.010, fz_top + 0.034), (fx - 0.018, fz_top - 0.014)],
            0.006,
            col,
            root,
            m_yellow,
        )
        fz_bot = -0.082 * (1 - t) - 0.024 * t
        _fin_plate(
            f"ca_ngu_finlet_b{k}",
            [(fx + 0.015, fz_bot + 0.014), (fx - 0.010, fz_bot - 0.030), (fx - 0.018, fz_bot + 0.014)],
            0.006,
            col,
            root,
            m_yellow,
        )

    # Long sleek swept-back pectoral fins & pelvic fins
    for side, tag in ((1, "L"), (-1, "R")):
        _wing_fin(
            f"ca_ngu_pec_{tag}",
            [(0.19, 0.105), (0.14, 0.145), (0.04, 0.215), (-0.09, 0.295), (-0.01, 0.165), (0.05, 0.115)],
            0.008,
            col,
            root,
            m_navy_mid,
            z_offset=-0.022,
            droop=-0.22,
            side=side,
        )
        _wing_fin(
            f"ca_ngu_pelvic_{tag}",
            [(0.17, 0.024), (0.11, 0.072), (0.03, 0.105), (0.08, 0.018)],
            0.006,
            col,
            root,
            m_navy_mid,
            z_offset=-0.138,
            droop=-0.32,
            side=side,
        )

    # Dramatic sharp crescent forked tail
    _fin_plate(
        "ca_ngu_tail",
        [
            (-0.34, 0.022),
            (-0.40, 0.095),
            (-0.46, 0.178),
            (-0.520, 0.275),
            (-0.478, 0.145),
            (-0.438, 0.048),
            (-0.422, 0.000),
            (-0.438, -0.048),
            (-0.478, -0.140),
            (-0.515, -0.252),
            (-0.450, -0.162),
            (-0.390, -0.085),
            (-0.34, -0.020),
        ],
        0.009,
        col,
        root,
        m_navy,
    )

    def paint(P, N):
        # Rich cobalt-navy back running all the way to the snout -> gleaming silvery-blue flank -> warm cream belly!
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        navy = np.array(_rgb(0x163672))
        cobalt = np.array(_rgb(0x264F96))
        steel = np.array(_rgb(0x7DA1CB))
        silver = np.array(_rgb(0xD4E0EE))
        cream = np.array(_rgb(0xE8CCA0))

        # Keep cobalt-navy sloping down cleanly to the snout tip (matching concept 1!)
        z_line = z + 0.048 * _smoothstep(0.24, 0.49, x)
        c = _mix(cream, silver, _smoothstep(-0.125, -0.028, z_line))
        c = _mix(c, steel, _smoothstep(0.005, 0.045, z_line))
        c = _mix(c, cobalt, _smoothstep(0.040, 0.068, z_line))
        c = _mix(c, navy, _smoothstep(0.070, 0.125, z_line))
        return c

    return root, paint, 0.0


def _eval_catmull_rom(ctrl, samples=24):
    """Evaluate a smooth Catmull-Rom spline through 3D control points."""
    pts = [Vector(p) for p in ctrl]
    ext = [pts[0] + (pts[0] - pts[1])] + pts + [pts[-1] + (pts[-1] - pts[-2])]
    out = []
    n_seg = len(pts) - 1
    for i in range(samples):
        u = i / (samples - 1) * n_seg
        seg = min(int(u), n_seg - 1)
        t = u - seg
        p0, p1, p2, p3 = ext[seg], ext[seg + 1], ext[seg + 2], ext[seg + 3]
        t2, t3 = t * t, t * t * t
        v = 0.5 * (
            (2.0 * p1)
            + (-p0 + p2) * t
            + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
            + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
        )
        out.append(v)
    return out


def _spline_tube(name, ctrl_pts, radius_fn, col, parent, mat=None, samples=22, segs=12, subd=1):
    """Sweep a smooth parallel-transport circular tube along a Catmull-Rom spline."""
    pts = _eval_catmull_rom(ctrl_pts, samples=samples)
    rings = []
    prev_t = None
    u_vec = None
    for idx, p in enumerate(pts):
        if idx == 0:
            t = (pts[1] - pts[0]).normalized()
        elif idx == len(pts) - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[idx + 1] - pts[idx - 1]).normalized()
        if prev_t is None:
            ref = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((0, 1, 0))
            u_vec = t.cross(ref).normalized()
        else:
            rot_q = prev_t.rotation_difference(t)
            u_vec = (rot_q @ u_vec).normalized()
        v_vec = t.cross(u_vec).normalized()
        prev_t = t
        frac = idx / (len(pts) - 1)
        r = radius_fn(frac)
        ring = [
            tuple(p + (u_vec * math.cos(2 * math.pi * k / segs) + v_vec * math.sin(2 * math.pi * k / segs)) * r)
            for k in range(segs)
        ]
        rings.append(ring)
    obj = _loft_rings(name, rings, col, parent, mat=mat, cap_front=True, cap_back=True)
    if subd > 0:
        _add_subsurf(obj, subd)
    return obj, pts


# ---------------------------------------------------------------------------
# 2. Mực ống (muc-ong) — high-craft coral/cream squid matching concept 1
# ---------------------------------------------------------------------------
def build_muc_ong(col):
    root = bpy.data.objects.new("muc_ong_root", None)
    col.objects.link(root)

    # Smooth subdivided mantle (conical bullet + sculpted flaring collar lip)
    mantle_profile = [
        (0.50, 0.002, 0.006, 0.006),
        (0.47, 0.003, 0.022, 0.020),
        (0.42, 0.004, 0.044, 0.040),
        (0.35, 0.005, 0.068, 0.062),
        (0.26, 0.006, 0.088, 0.080),
        (0.16, 0.005, 0.100, 0.092),
        (0.08, 0.004, 0.104, 0.096),
        (0.03, 0.003, 0.102, 0.094),
        (0.005, 0.002, 0.112, 0.102),  # sculpted mantle collar rim
        (-0.015, 0.001, 0.104, 0.094),
        (-0.025, 0.000, 0.078, 0.072),
    ]
    rings = [_oval_ring(x, 0.0, zc, ry, rz, segs=24) for x, zc, ry, rz in mantle_profile]
    mantle = _loft_rings("muc_ong_mantle", rings, col, root, mat=None)
    _add_subsurf(mantle, levels=2)

    m_coral = _mat("squid_coral", 0xE26D58, rough=0.40)
    m_coral_soft = _mat("squid_coral_soft", 0xEC846F, rough=0.42)
    m_coral_dark = _mat("squid_coral_dark", 0xC64D3B, rough=0.42)
    m_cream = _mat("squid_cream", 0xF5D9C4, rough=0.40)
    m_sucker = _mat("squid_sucker", 0xFAEFE0, rough=0.38)

    # Plump softly rounded triangular apex ear-fins (wider & slightly flared like concept!)
    for side, tag in ((1, "L"), (-1, "R")):
        fin = _wing_fin(
            f"muc_ong_fin_{tag}",
            [
                (0.48, 0.015),
                (0.41, 0.145),
                (0.32, 0.245),
                (0.25, 0.225),
                (0.21, 0.135),
                (0.25, 0.068),
            ],
            0.018,
            col,
            root,
            m_coral_soft,
            z_offset=0.024,
            droop=0.10,
            side=side,
        )
        _add_subsurf(fin, levels=2)

    # Sculpted head tucking into mantle collar
    head_stations = [
        (0.00, 0.000, 0.076, 0.070),
        (-0.04, 0.000, 0.084, 0.076),
        (-0.09, 0.000, 0.074, 0.066),
        (-0.14, 0.000, 0.056, 0.050),
    ]
    head = _loft_rings(
        "muc_ong_head",
        [_oval_ring(x, 0.0, zc, ry, rz, segs=20) for x, zc, ry, rz in head_stations],
        col,
        root,
        m_coral,
    )
    _add_subsurf(head, levels=1)

    # Raised eye sockets + big glossy expressive eyes
    for side, tag in ((1, "L"), (-1, "R")):
        _sphere(
            f"muc_ong_socket_{tag}",
            (-0.048, 0.070 * side, 0.014),
            0.046,
            col,
            root,
            m_coral_dark,
            scale=(1.05, 0.72, 1.02),
            segs=16,
            rings=12,
        )
    _add_eye_pair("muc_ong", -0.048, 0.082, 0.014, 0.040, col, root, rim_hex=0xFBF6EE, iris_hex=0x231612, squash_y=0.72)

    # 8 gracefully curved arms radiating naturally in a lively crown (Catmull-Rom + Subsurf)
    arm_ctrls = [
        # Upper-inner pair
        [(-0.12, 0.022, 0.026), (-0.21, 0.044, 0.036), (-0.30, 0.056, 0.015), (-0.37, 0.042, -0.018)],
        [(-0.12, -0.022, 0.026), (-0.21, -0.044, 0.036), (-0.30, -0.056, 0.015), (-0.37, -0.042, -0.018)],
        # Mid-outer pair (fanned gracefully out)
        [(-0.12, 0.044, 0.006), (-0.21, 0.085, 0.002), (-0.30, 0.112, -0.028), (-0.36, 0.088, -0.058)],
        [(-0.12, -0.044, 0.006), (-0.21, -0.085, 0.002), (-0.30, -0.112, -0.028), (-0.36, -0.088, -0.058)],
        # Lower-outer pair
        [(-0.12, 0.036, -0.024), (-0.20, 0.068, -0.054), (-0.29, 0.075, -0.082), (-0.35, 0.048, -0.092)],
        [(-0.12, -0.036, -0.024), (-0.20, -0.068, -0.054), (-0.29, -0.075, -0.082), (-0.35, -0.048, -0.092)],
        # Lower-inner pair
        [(-0.12, 0.016, -0.034), (-0.20, 0.028, -0.066), (-0.28, 0.022, -0.094), (-0.34, 0.008, -0.104)],
        [(-0.12, -0.016, -0.034), (-0.20, -0.028, -0.066), (-0.28, -0.022, -0.094), (-0.34, -0.008, -0.104)],
    ]
    for idx, ctrl in enumerate(arm_ctrls):
        mat_arm = m_coral if idx % 2 == 0 else m_coral_dark
        _, pts = _spline_tube(
            f"muc_ong_arm_{idx}",
            ctrl,
            lambda t: 0.022 * (1.0 - 0.78 * (t ** 1.25)),
            col,
            root,
            mat=mat_arm,
            samples=18,
            segs=10,
            subd=1,
        )
        # Cute small cream suction bumps along the underside of the outer 4 arms
        if idx in (2, 3, 4, 5):
            for k in range(3, 14, 3):
                p = pts[k]
                _sphere(
                    f"muc_ong_sucker_{idx}_{k}",
                    (p.x, p.y * 0.92, p.z - 0.012),
                    0.0065,
                    col,
                    root,
                    m_sucker,
                    scale=(1.0, 1.0, 0.65),
                    segs=8,
                    rings=6,
                )

    # 2 long sweeping S-curved tentacles with widened spoon/paddle club tips (graceful wide ribbon sweep!)
    for side, tag in ((1, "L"), (-1, "R")):
        ctrl = [
            (-0.11, side * 0.044, -0.010),
            (-0.19, side * 0.125, -0.042),
            (-0.29, side * 0.225, -0.072),
            (-0.38, side * 0.245, -0.012),
            (-0.45, side * 0.205, 0.055),
            (-0.49, side * 0.265, 0.075),
        ]

        def tent_rad(t):
            # Slender smooth stalk widening into a paddle club at t in [0.74..0.92] then tapering to tip
            base = 0.016 * (1.0 - 0.35 * t)
            club = 0.014 * math.exp(-(((t - 0.84) / 0.09) ** 2))
            tip_fade = 1.0 - max(0.0, (t - 0.90) / 0.10) * 0.78
            return (base + club) * tip_fade

        _, t_pts = _spline_tube(
            f"muc_ong_tentacle_{tag}",
            ctrl,
            tent_rad,
            col,
            root,
            mat=m_cream,
            samples=28,
            segs=12,
            subd=1,
        )
        # Coral accent cap on the outer paddle tip
        p_club = t_pts[23]
        _sphere(
            f"muc_ong_club_dot_{tag}",
            (p_club.x, p_club.y + side * 0.005, p_club.z + 0.006),
            0.012,
            col,
            root,
            m_coral,
            scale=(1.6, 0.85, 0.65),
            segs=10,
            rings=8,
        )

    def paint(P, N):
        # Coral-pink dorsal mantle with crisp oval coral spots, creamy-ivory underside
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        coral = np.array(_rgb(0xEC816A))
        coral_rich = np.array(_rgb(0xDF6650))
        spot = np.array(_rgb(0xBE4331))
        cream = np.array(_rgb(0xF8EAD4))
        c = _mix(cream, coral, _smoothstep(-0.028, 0.018, z))
        c = _mix(c, coral_rich, _smoothstep(0.04, 0.09, z))
        # Crisp oval dorsal spots along the mantle (in normalized coords: mantle x in [0.00..+0.49])
        spots = [
            (0.40, 0.010, 0.036, 0.028, 0.020),
            (0.32, -0.026, 0.056, 0.038, 0.026),
            (0.24, 0.032, 0.072, 0.044, 0.030),
            (0.16, -0.024, 0.082, 0.042, 0.028),
            (0.08, 0.024, 0.086, 0.036, 0.026),
            (0.28, 0.002, 0.078, 0.034, 0.024),
            (0.19, 0.058, 0.048, 0.030, 0.022),
            (0.19, -0.058, 0.048, 0.030, 0.022),
            (0.11, 0.064, 0.044, 0.028, 0.020),
            (0.11, -0.064, 0.044, 0.028, 0.020),
        ]
        for sx, sy, sz, rx, ry in spots:
            d = np.sqrt(((x - sx) / rx) ** 2 + ((y - sy) / ry) ** 2 + ((z - sz) / 0.045) ** 2)
            mask = (1.0 - _smoothstep(0.76, 1.0, d)) * _smoothstep(-0.005, 0.025, z)
            c = _mix(c, spot, mask)
        return c

    return root, paint, 0.0


def _add_subsurf(obj, levels=2):
    md = obj.modifiers.new("Subsurf", "SUBSURF")
    md.levels = levels
    md.render_levels = levels
    return obj


def _flared_spine(name, base_loc, normal, radius, length, col, parent, mat=None, segs=12):
    """Smooth flared conical spine (curved fillet base + rounded tip) matching stylized concept art."""
    d = Vector(normal).normalized()
    up = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((0, 1, 0))
    u = d.cross(up).normalized()
    v = d.cross(u).normalized()
    origin = Vector(base_loc)
    # Profile along spine axis: flared skirt -> smooth cone -> soft rounded tip
    profile = [
        (-0.008, radius * 1.45),
        (0.000, radius * 1.15),
        (length * 0.20, radius * 0.78),
        (length * 0.55, radius * 0.45),
        (length * 0.85, radius * 0.18),
        (length * 0.98, radius * 0.05),
    ]
    rings = []
    for h, r in profile:
        c = origin + d * h
        ring = [tuple(c + (u * math.cos(2 * math.pi * k / segs) + v * math.sin(2 * math.pi * k / segs)) * r) for k in range(segs)]
        rings.append(ring)
    return _loft_rings(name, rings, col, parent, mat=mat, cap_front=False, cap_back=True)


def _rayed_fan_fin(name, base_pt, axis_dir, span_dir, length, width, thickness, col, parent, mat=None, rays=5, curve=0.0, subd=1):
    """Smooth organic fan-shaped fin with subtle radiating fin-ray ridges and rounded outer edge."""
    b = Vector(base_pt)
    ax = Vector(axis_dir).normalized()
    sp = Vector(span_dir).normalized()
    # Orthogonal thickness direction
    th = ax.cross(sp).normalized()
    sp = th.cross(ax).normalized()

    nu, nv = 8, rays * 4 + 1
    bm = bmesh.new()
    top_g, bot_g = [], []
    for iu in range(nu):
        u = iu / (nu - 1)  # 0 (root) .. 1 (outer rounded tip)
        # Fan widens smoothly toward u=0.72 then rounds smoothly at tip
        half_w = width * (0.28 + 0.72 * math.sin(min(1.0, u * 1.15) * math.pi * 0.5)) * (1.0 - 0.12 * u * u)
        t_row, b_row = [], []
        for iv in range(nv):
            v = -1.0 + 2.0 * iv / (nv - 1)  # -1 .. +1
            # Rounded fan tip arc
            arc = math.sqrt(max(0.04, 1.0 - 0.55 * v * v))
            dist = length * u * arc
            y_off = v * half_w
            bend = curve * (u * u) * (1.0 - 0.3 * v * v)
            # Subtle radiating fin-ray ripple
            ripple = 0.28 * math.cos(v * rays * math.pi) * math.sin(u * math.pi)
            edge_taper = math.sqrt(max(0.02, 1.0 - v * v)) * (1.0 - 0.75 * u * u)
            thick = thickness * max(0.12, edge_taper * (1.0 + ripple))
            pos = b + ax * dist + sp * y_off + th * bend
            t_row.append(bm.verts.new(pos + th * thick))
            b_row.append(bm.verts.new(pos - th * thick))
        top_g.append(t_row)
        bot_g.append(b_row)

    for iu in range(nu - 1):
        for iv in range(nv - 1):
            bm.faces.new((top_g[iu][iv], top_g[iu + 1][iv], top_g[iu + 1][iv + 1], top_g[iu][iv + 1]))
            bm.faces.new((bot_g[iu][iv], bot_g[iu][iv + 1], bot_g[iu + 1][iv + 1], bot_g[iu + 1][iv]))
    for iu in range(nu - 1):
        bm.faces.new((top_g[iu][0], bot_g[iu][0], bot_g[iu + 1][0], top_g[iu + 1][0]))
        bm.faces.new((top_g[iu][-1], top_g[iu + 1][-1], bot_g[iu + 1][-1], bot_g[iu][-1]))
    for iv in range(nv - 1):
        bm.faces.new((top_g[0][iv], top_g[0][iv + 1], bot_g[0][iv + 1], bot_g[0][iv]))
        bm.faces.new((top_g[-1][iv], bot_g[-1][iv], bot_g[-1][iv + 1], top_g[-1][iv + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = _link_obj(name, me, col, parent, mat=mat)
    if subd > 0:
        _add_subsurf(obj, subd)
    return obj


# ---------------------------------------------------------------------------
# 3. Cá nóc (ca-noc) — high-craft plump spotted pufferfish matching concept 1
# ---------------------------------------------------------------------------
def build_ca_noc(col):
    root = bpy.data.objects.new("ca_noc_root", None)
    col.objects.link(root)

    # High-res subdivided plump body (base 32x24 + Subsurf 2 -> ~12k smooth tris for razor-sharp spots!)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=24, radius=0.31)
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        # Plump cheeks, fuller rounded belly, gentle taper into tail peduncle
        sx = 1.08
        sy = 0.96 + 0.06 * max(0.0, -z / 0.31)
        sz = 0.98
        if x < -0.10:
            t = (-0.10 - x) / 0.21
            t2 = t * t
            sy *= max(0.28, 1.0 - 0.68 * t2)
            sz *= max(0.32, 1.0 - 0.64 * t2)
        # Subtle cheek fullness around eye/mouth region
        cheek = 0.015 * math.exp(-((x - 0.16) ** 2 / 0.02 + (z + 0.03) ** 2 / 0.025))
        # Subtle brow ridge above each eye
        brow_l = 0.016 * math.exp(-((x - 0.21) ** 2 / 0.004 + (y - 0.16) ** 2 / 0.005 + (z - 0.12) ** 2 / 0.003))
        brow_r = 0.016 * math.exp(-((x - 0.21) ** 2 / 0.004 + (y + 0.16) ** 2 / 0.005 + (z - 0.12) ** 2 / 0.003))
        v.co = Vector((x * sx + 0.05, y * sy + math.copysign(cheek, y), z * sz + brow_l + brow_r))
    me = bpy.data.meshes.new("ca_noc_body")
    bm.to_mesh(me)
    bm.free()
    body = _link_obj("ca_noc_body", me, col, root, mat=None)
    _add_subsurf(body, levels=2)

    m_lip = _mat("puffer_lip", 0xE6A07A, rough=0.42)
    m_lip_in = _mat("puffer_lip_in", 0x4E281F, rough=0.50)

    # Cute pursed oval lips (torus-like plump upper & lower lip + dark inner mouth)
    lip_rings = []
    segs = 20
    for k in range(10):
        a = 2.0 * math.pi * k / 10
        rx = 0.018 * math.cos(a)
        rr = 0.015 * math.sin(a)
        ring = []
        for i in range(segs):
            th = 2.0 * math.pi * i / segs
            ly = (0.042 + rr) * math.cos(th)
            lz = (0.026 + rr) * math.sin(th)
            # Slight smile curve
            lx = 0.376 + rx - 0.008 * (math.cos(th) ** 2)
            ring.append((lx, ly, -0.022 + lz))
        lip_rings.append(ring)
    lip_rings.append(lip_rings[0])
    lip_obj = _loft_rings("ca_noc_lips", lip_rings, col, root, mat=m_lip, cap_front=False, cap_back=False)
    _add_subsurf(lip_obj, levels=1)
    _sphere("ca_noc_mouth_in", (0.374, 0.0, -0.022), 0.026, col, root, m_lip_in, scale=(0.5, 1.35, 0.78), segs=14, rings=10)

    # Big glossy expressive eyes with warm eyelid socket, crisp cream sclera, dark brown iris & tiny bright highlight
    m_eyelid = _mat("puffer_eyelid", 0xC49438, rough=0.42)
    for side, tag in ((1, "L"), (-1, "R")):
        _sphere(
            f"ca_noc_socket_{tag}",
            (0.242, 0.188 * side, 0.066),
            0.075,
            col,
            root,
            m_eyelid,
            scale=(1.02, 0.68, 1.02),
            segs=18,
            rings=12,
        )
    _add_eye_pair("ca_noc", 0.252, 0.204, 0.066, 0.066, col, root, rim_hex=0xFCF8EE, iris_hex=0x2B1A0E, squash_y=0.72)

    m_fin_cream = _mat("puffer_fin_cream", 0xEFE0B5, rough=0.38)
    m_fin_gold = _mat("puffer_fin_gold", 0xDEC482, rough=0.40)

    # Soft organic rayed fan fins with dedicated clean fin material (no spot bleed!)
    for side, tag in ((1, "L"), (-1, "R")):
        _rayed_fan_fin(
            f"ca_noc_pec_{tag}",
            base_pt=(0.08, 0.275 * side, -0.025),
            axis_dir=(-0.62, 0.76 * side, -0.18),
            span_dir=(0.22, 0.12 * side, 0.96),
            length=0.145,
            width=0.105,
            thickness=0.011,
            col=col,
            parent=root,
            mat=m_fin_cream,
            rays=5,
            curve=-0.020 * side,
            subd=1,
        )
    # Rounded dorsal fan fin (vertical in XZ plane!)
    _rayed_fan_fin(
        "ca_noc_dorsal",
        base_pt=(-0.10, 0.0, 0.235),
        axis_dir=(-0.48, 0.0, 0.88),
        span_dir=(0.88, 0.0, 0.48),
        length=0.135,
        width=0.085,
        thickness=0.011,
        col=col,
        parent=root,
        mat=m_fin_gold,
        rays=5,
        curve=0.0,
        subd=1,
    )
    # Rounded anal fan fin (vertical in XZ plane!)
    _rayed_fan_fin(
        "ca_noc_anal",
        base_pt=(-0.10, 0.0, -0.225),
        axis_dir=(-0.45, 0.0, -0.89),
        span_dir=(0.89, 0.0, -0.45),
        length=0.105,
        width=0.068,
        thickness=0.010,
        col=col,
        parent=root,
        mat=m_fin_cream,
        rays=4,
        curve=0.0,
        subd=1,
    )
    # Soft rounded fan tail fin (matching concept!)
    _rayed_fan_fin(
        "ca_noc_tail",
        base_pt=(-0.27, 0.0, 0.0),
        axis_dir=(-1.0, 0.0, 0.0),
        span_dir=(0.0, 0.0, 1.0),
        length=0.205,
        width=0.135,
        thickness=0.012,
        col=col,
        parent=root,
        mat=m_fin_gold,
        rays=6,
        curve=0.0,
        subd=1,
    )

    # Smooth flared conical spines (no material -> inherit exact skin colour at their base!)
    n_pts = 34
    phi = math.pi * (3.0 - math.sqrt(5.0))
    spine_idx = 0
    for i in range(n_pts):
        z_u = 1.0 - (2.0 * (i + 0.5) / n_pts)
        r_xy = math.sqrt(max(0.0, 1.0 - z_u * z_u))
        theta = phi * i
        nx = r_xy * math.cos(theta)
        ny = r_xy * math.sin(theta)
        nz = z_u
        # Keep clear of face/eyes (+X), pectoral fins, and tail (-X)
        if nx > 0.52 or nx < -0.62:
            continue
        if abs(nx - 0.08) < 0.25 and abs(ny) > 0.78 and abs(nz) < 0.35:
            continue
        sy = 0.96 + 0.06 * max(0.0, -nz)
        bx = 0.05 + nx * 0.31 * 1.08 * 0.97
        by = ny * 0.31 * sy * 0.97
        bz = nz * 0.31 * 0.98 * 0.97
        _flared_spine(
            f"ca_noc_spine_{spine_idx}",
            (bx, by, bz),
            (nx, ny, nz),
            radius=0.022,
            length=0.056,
            col=col,
            parent=root,
            mat=None,
            segs=10,
        )
        spine_idx += 1

    def paint(P, N):
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        olive = np.array(_rgb(0x9A8635))
        amber = np.array(_rgb(0xD99630))
        warm_cheek = np.array(_rgb(0xE8AD45))
        cream = np.array(_rgb(0xF6EBD4))
        fin_tip = np.array(_rgb(0xF2E2B8))
        spot_dark = np.array(_rgb(0x5E3E14))
        spot_mid = np.array(_rgb(0x7B551C))

        # Smooth olive-gold back -> warm amber cheek band -> creamy-white belly
        c = _mix(cream, warm_cheek, _smoothstep(-0.075, -0.010, z))
        c = _mix(c, amber, _smoothstep(-0.015, 0.065, z))
        c = _mix(c, olive, _smoothstep(0.075, 0.20, z))

        # Crisp round polka-dots across forehead, crown & flanks (in normalized P coords: body x in [-0.30..+0.44], z up to +0.36)
        spots = [
            # Forehead & front crown (clearly visible in 3/4 hero view!)
            (0.32, 0.00, 0.24, 0.040, True),
            (0.28, 0.12, 0.23, 0.036, False),
            (0.28, -0.12, 0.23, 0.036, False),
            (0.20, 0.00, 0.33, 0.048, True),
            (0.18, 0.16, 0.27, 0.046, True),
            (0.18, -0.16, 0.27, 0.046, True),
            (0.22, 0.24, 0.17, 0.038, False),
            (0.22, -0.24, 0.17, 0.038, False),
            # Mid crown & upper flanks
            (0.05, 0.00, 0.35, 0.052, True),
            (0.04, 0.21, 0.26, 0.048, True),
            (0.04, -0.21, 0.26, 0.048, True),
            (0.08, 0.29, 0.13, 0.042, True),
            (0.08, -0.29, 0.13, 0.042, True),
            # Rear crown & flanks
            (-0.10, 0.00, 0.30, 0.044, True),
            (-0.10, 0.18, 0.22, 0.046, True),
            (-0.10, -0.18, 0.22, 0.046, True),
            (-0.06, 0.30, 0.11, 0.044, True),
            (-0.06, -0.30, 0.11, 0.044, True),
            (-0.18, 0.20, 0.09, 0.036, False),
            (-0.18, -0.20, 0.09, 0.036, False),
        ]
        for sx, sy, sz, sr, is_dark in spots:
            d = np.sqrt((x - sx) ** 2 + (y - sy) ** 2 + (z - sz) ** 2)
            mask = (1.0 - _smoothstep(sr * 0.80, sr, d)) * _smoothstep(-0.01, 0.035, z)
            c = _mix(c, spot_dark if is_dark else spot_mid, mask)
        return c

    return root, paint, -0.05


# ---------------------------------------------------------------------------
# 4. Cá đuối (ca-duoi) — high-craft gliding ray matching concept 2
# ---------------------------------------------------------------------------
def build_ca_duoi(col):
    root = bpy.data.objects.new("ca_duoi_root", None)
    col.objects.link(root)

    # Single silky Subdivision Surface wing disc (no glued rim tube!):
    # Smoothly rounded nose, broad rounded wingtips curling gracefully upward, sculpted head/eye mounds & spine.
    nx, ny = 22, 26
    bm = bmesh.new()
    top_grid, bot_grid = [], []

    def _ray_span(u):
        # Smooth C^inf kite curve with softly rounded nose, broad silky-round wingtips & gentle trailing taper
        # Skew u so peak sits smoothly around u = 0.46 with zero piecewise corner
        s = u ** 0.88
        return 0.036 + 0.436 * (math.sin(s * math.pi) ** 0.78) * (1.0 - 0.14 * (1.0 - u) ** 2)

    for ix in range(nx):
        u = ix / (nx - 1)
        x = -0.16 + u * 0.56
        span = _ray_span(u)
        t_row, b_row = [], []
        for iy in range(ny):
            v = -1.0 + 2.0 * iy / (ny - 1)  # -1 .. +1
            y = v * span
            av = abs(v)
            # Raised central torso/spine ridge
            spine = math.exp(-((av * 2.8) ** 2)) * (math.sin(max(0.0, min(1.0, u)) * math.pi) ** 0.65)
            # Softly sculpted dorsal brow/eye mounds integrated directly into the mesh
            brow_l = 0.028 * math.exp(-(((x - 0.20) / 0.065) ** 2 + ((y - 0.088) / 0.045) ** 2))
            brow_r = 0.028 * math.exp(-(((x - 0.20) / 0.065) ** 2 + ((y + 0.088) / 0.045) ** 2))
            # Dramatic graceful wingtip curl upward (exposing the warm cream underside in 3/4 view!)
            wing_env = math.sin(max(0.0, min(1.0, (u - 0.06) / 0.88)) * math.pi) ** 1.15
            curl = (av ** 2.3) * 0.205 * wing_env
            # Subtle graceful wave along the trailing wing margin
            trail_wave = -0.018 * (av ** 1.6) * math.exp(-(((u - 0.16) / 0.14) ** 2))
            # Smooth rolled edge thickness (slightly plump at outer rim, thick along spine)
            edge_round = math.sqrt(max(0.08, 1.0 - av * av))
            rim_lip = 0.008 * (av ** 4)
            thick_top = (0.012 + 0.062 * spine) * (0.30 + 0.70 * edge_round) + rim_lip + brow_l + brow_r
            thick_bot = (0.010 + 0.024 * spine) * (0.30 + 0.70 * edge_round) + rim_lip
            z_mid = curl + trail_wave
            t_row.append(bm.verts.new((x, y, z_mid + thick_top)))
            b_row.append(bm.verts.new((x, y, z_mid - thick_bot)))
        top_grid.append(t_row)
        bot_grid.append(b_row)

    for ix in range(nx - 1):
        for iy in range(ny - 1):
            bm.faces.new((top_grid[ix][iy], top_grid[ix + 1][iy], top_grid[ix + 1][iy + 1], top_grid[ix][iy + 1]))
            bm.faces.new((bot_grid[ix][iy], bot_grid[ix][iy + 1], bot_grid[ix + 1][iy + 1], bot_grid[ix + 1][iy]))
    for ix in range(nx - 1):
        bm.faces.new((top_grid[ix][0], bot_grid[ix][0], bot_grid[ix + 1][0], top_grid[ix + 1][0]))
        bm.faces.new((top_grid[ix][-1], top_grid[ix + 1][-1], bot_grid[ix + 1][-1], bot_grid[ix][-1]))
    for iy in range(ny - 1):
        bm.faces.new((top_grid[0][iy], top_grid[0][iy + 1], bot_grid[0][iy + 1], bot_grid[0][iy]))
        bm.faces.new((top_grid[-1][iy], bot_grid[-1][iy], bot_grid[-1][iy + 1], top_grid[-1][iy + 1]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("ca_duoi_body")
    bm.to_mesh(me)
    bm.free()
    body = _link_obj("ca_duoi_body", me, col, root, mat=None)
    _add_subsurf(body, levels=2)

    m_slate = _mat("ray_slate", 0x5B7497, rough=0.40)
    m_ray_iris = _mat("ray_eye_iris", 0x161D28, rough=0.12)
    m_ray_rim = _mat("ray_eye_rim", 0xDCE8F5, rough=0.30)
    m_ray_spec = _mat("ray_eye_spec", 0xFFFFFF, rough=0.08)

    # Small glossy dark eyes nestled inside the sculpted brow mounds (slate hood + dark pupil visible from 3/4 & top)
    for side, tag in ((1, "L"), (-1, "R")):
        _sphere(
            f"ca_duoi_hood_{tag}",
            (0.205, 0.086 * side, 0.072),
            0.025,
            col,
            root,
            m_slate,
            scale=(1.25, 0.95, 0.72),
            segs=14,
            rings=10,
        )
        _sphere(
            f"ca_duoi_eye_rim_{tag}",
            (0.214, 0.095 * side, 0.075),
            0.016,
            col,
            root,
            m_ray_rim,
            scale=(1.0, 0.85, 0.92),
            segs=14,
            rings=10,
        )
        _sphere(
            f"ca_duoi_eye_iris_{tag}",
            (0.218, 0.100 * side, 0.078),
            0.0125,
            col,
            root,
            m_ray_iris,
            scale=(1.0, 0.85, 0.92),
            segs=14,
            rings=10,
        )
        _sphere(
            f"ca_duoi_eye_spec_{tag}",
            (0.222, 0.104 * side, 0.084),
            0.0042,
            col,
            root,
            m_ray_spec,
            segs=8,
            rings=6,
        )

    # Small softly rounded pelvic fins flanking tail base (Subsurf level 2!)
    for side, tag in ((1, "L"), (-1, "R")):
        pelv = _wing_fin(
            f"ca_duoi_pelvic_{tag}",
            [(-0.12, 0.028), (-0.15, 0.095), (-0.21, 0.092), (-0.24, 0.052), (-0.20, 0.018)],
            0.009,
            col,
            root,
            m_slate,
            z_offset=0.006,
            droop=-0.02,
            side=side,
        )
        _add_subsurf(pelv, levels=2)

    # Smooth slender whip tail arching gently upward behind (Catmull-Rom + Subsurf)
    tail_ctrl = [
        (-0.12, 0.0, 0.018),
        (-0.24, 0.0, 0.024),
        (-0.37, 0.0, 0.042),
        (-0.48, 0.0, 0.066),
        (-0.58, 0.0, 0.092),
    ]
    _spline_tube(
        "ca_duoi_tail",
        tail_ctrl,
        lambda t: 0.024 * ((1.0 - t) ** 1.15) + 0.0025,
        col,
        root,
        mat=m_slate,
        samples=24,
        segs=10,
        subd=1,
    )

    def paint(P, N):
        # Seamless slate-blue back, crisp pale ice-blue perimeter border, warm cream underside
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        nz = N[:, 2]
        slate = np.array(_rgb(0x617B9E))
        slate_mid = np.array(_rgb(0x526B8E))
        slate_deep = np.array(_rgb(0x41597A))
        rim = np.array(_rgb(0xD2E3F4))
        cream = np.array(_rgb(0xF2E2CA))

        # Estimate normalized span at each vertex's x (in normalized coords: x in [-0.5..+0.5])
        # Map x back to u in [0..1] for the wing disc (original x in [-0.16..+0.40], shifted ~ +0.08 after centering)
        u_est = np.clip((x - (-0.08)) / 0.56, 0.0, 1.0)
        s_est = u_est ** 0.88
        span_est = 0.036 + 0.436 * (np.sin(s_est * math.pi) ** 0.78) * (1.0 - 0.14 * (1.0 - u_est) ** 2)
        # Account for uniform scale (~1 / 0.98)
        av_est = np.abs(y) / np.maximum(0.04, span_est * 1.01)

        # Top surface shading: slightly deeper along central torso/spine, soft slate on wings
        top_col = _mix(slate, slate_mid, _smoothstep(0.55, 0.15, av_est))
        top_col = _mix(top_col, slate_deep, _smoothstep(0.04, 0.10, z) * _smoothstep(0.4, 0.1, av_est))

        # Underside (warm creamy-peach) vs top (slate blue)
        top_mask = _smoothstep(-0.18, 0.22, nz)
        c = _mix(cream, top_col, top_mask)

        # Seamless pale ice-blue border along the outer wing margin & rounded nose!
        rim_side = _smoothstep(0.86, 0.94, av_est)
        rim_nose = _smoothstep(0.91, 0.97, u_est)
        rim_edge = (1.0 - np.abs(nz)) * _smoothstep(-0.06, 0.06, x)
        rim_mask = np.clip(np.maximum(np.maximum(rim_side, rim_nose), rim_edge * 0.95), 0.0, 1.0)
        # Keep the rim mostly on the outer lip & upper edge, fading cleanly into cream underneath
        rim_mask *= _smoothstep(-0.55, -0.10, nz)
        c = _mix(c, rim, rim_mask)
        return c

    return root, paint, 0.0


# ---------------------------------------------------------------------------
# 5. Cá kiếm (ca-kiem) — high-craft streamlined swordfish matching concept 2
# ---------------------------------------------------------------------------
def build_ca_kiem(col):
    root = bpy.data.objects.new("ca_kiem_root", None)
    col.objects.link(root)

    # ONE continuous sleek hydrodynamic loft from sword tip (+0.52) through head, torso & slim peduncle (-0.36)!
    # No forehead bump or abrupt step where the sword meets the head (exact concept 2 silhouette!).
    stations = [
        (0.53, 0.002, 0.0012, 0.0010),
        (0.45, 0.003, 0.0055, 0.0042),
        (0.36, 0.004, 0.0110, 0.0082),
        (0.27, 0.005, 0.0175, 0.0135),
        (0.20, 0.003, 0.0255, 0.0240),
        (0.15, -0.002, 0.0390, 0.0450),
        (0.09, -0.002, 0.0550, 0.0680),
        (0.02, 0.000, 0.0640, 0.0800),
        (-0.07, 0.001, 0.0620, 0.0770),
        (-0.16, 0.001, 0.0500, 0.0620),
        (-0.24, 0.001, 0.0340, 0.0410),
        (-0.31, 0.001, 0.0200, 0.0230),
        (-0.37, 0.001, 0.0110, 0.0125),
    ]
    rings = [_oval_ring(x, 0.0, zc, ry, rz, segs=24, z_skew=-0.04) for x, zc, ry, rz in stations]
    body = _loft_rings("ca_kiem_body", rings, col, root, mat=None)
    _add_subsurf(body, levels=2)

    m_steel = _mat("sword_steel", 0x456389, rough=0.36)
    m_steel_deep = _mat("sword_steel_deep", 0x355075, rough=0.38)
    m_fin = _mat("sword_fin", 0x5B7A9E, rough=0.40)
    m_mouth = _mat("sword_mouth", 0x6F4342, rough=0.48)

    # Subtle recessed mouth crease tucked neatly under the sword base (flush with chin, no protruding white chin)
    _sphere(
        "ca_kiem_mouth",
        (0.185, 0.0, -0.014),
        0.015,
        col,
        root,
        m_mouth,
        scale=(2.3, 0.95, 0.28),
        segs=12,
        rings=8,
    )

    # Crisp glossy eyes set cleanly on the sleek head
    _add_eye_pair("ca_kiem", 0.140, 0.038, 0.010, 0.019, col, root, rim_hex=0xDCE6F2, iris_hex=0x16202E, squash_y=0.72)

    # Helper: build a smooth curved sickle fin by lofting cross-sections along a 2D spine curve!
    def _sickle_fin_xz(name, lead_pts, trail_pts, base_thick, mat_f):
        n = len(lead_pts)
        bm = bmesh.new()
        rings_f = []
        for i in range(n):
            t = i / (n - 1)
            lx, lz = lead_pts[i]
            tx, tz = trail_pts[i]
            mx, mz = (lx + tx) * 0.5, (lz + tz) * 0.5
            # Plump foil cross-section tapering smoothly to zero thickness at tip
            th = base_thick * ((1.0 - t) ** 0.75) + 0.0012
            ring = [
                bm.verts.new((lx, 0.0, lz)),
                bm.verts.new((lx * 0.65 + tx * 0.35, th, lz * 0.65 + tz * 0.35)),
                bm.verts.new((mx, th * 0.85, mz)),
                bm.verts.new((tx, 0.0, tz)),
                bm.verts.new((mx, -th * 0.85, mz)),
                bm.verts.new((lx * 0.65 + tx * 0.35, -th, lz * 0.65 + tz * 0.35)),
            ]
            rings_f.append(ring)
        for r0, r1 in zip(rings_f, rings_f[1:]):
            for k in range(6):
                j = (k + 1) % 6
                bm.faces.new((r0[k], r0[j], r1[j], r1[k]))
        # Cap tip
        tip_c = bm.verts.new(sum((v.co for v in rings_f[-1]), Vector()) / 6.0)
        for k in range(6):
            j = (k + 1) % 6
            bm.faces.new((rings_f[-1][k], rings_f[-1][j], tip_c))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        ob = _link_obj(name, me, col, root, mat=mat_f)
        _add_subsurf(ob, levels=1)
        return ob

    # Tall gracefully curved sickle-sail 1st dorsal fin (smooth sweeping front & concave back!)
    _sickle_fin_xz(
        "ca_kiem_dorsal1",
        lead_pts=[(0.095, 0.055), (0.078, 0.115), (0.048, 0.175), (0.008, 0.228), (-0.036, 0.268)],
        trail_pts=[(-0.070, 0.055), (-0.015, 0.105), (0.002, 0.160), (-0.008, 0.215), (-0.040, 0.265)],
        base_thick=0.011,
        mat_f=m_steel,
    )

    # Tiny curved 2nd dorsal fin near tail peduncle
    _sickle_fin_xz(
        "ca_kiem_dorsal2",
        lead_pts=[(-0.245, 0.026), (-0.270, 0.048), (-0.292, 0.062)],
        trail_pts=[(-0.298, 0.018), (-0.292, 0.040), (-0.296, 0.060)],
        base_thick=0.005,
        mat_f=m_steel,
    )

    # Curved anal fin + tiny 2nd anal fin
    _sickle_fin_xz(
        "ca_kiem_anal1",
        lead_pts=[(-0.135, -0.048), (-0.168, -0.088), (-0.205, -0.118), (-0.228, -0.132)],
        trail_pts=[(-0.218, -0.032), (-0.208, -0.068), (-0.215, -0.104), (-0.230, -0.130)],
        base_thick=0.007,
        mat_f=m_fin,
    )
    _sickle_fin_xz(
        "ca_kiem_anal2",
        lead_pts=[(-0.260, -0.022), (-0.285, -0.040), (-0.302, -0.050)],
        trail_pts=[(-0.305, -0.016), (-0.300, -0.034), (-0.304, -0.048)],
        base_thick=0.004,
        mat_f=m_fin,
    )

    # Sleek curved sickle pectoral fins (swept back & angled gracefully downward like concept 2!)
    for side, tag in ((1, "L"), (-1, "R")):
        bm = bmesh.new()
        p_lead = [
            (0.068, side * 0.046, -0.042),
            (0.042, side * 0.082, -0.074),
            (-0.005, side * 0.132, -0.114),
            (-0.068, side * 0.180, -0.152),
            (-0.120, side * 0.208, -0.175),
        ]
        p_trail = [
            (0.008, side * 0.046, -0.044),
            (-0.012, side * 0.075, -0.070),
            (-0.045, side * 0.115, -0.106),
            (-0.088, side * 0.162, -0.144),
            (-0.124, side * 0.205, -0.173),
        ]
        rings_p = []
        for i in range(len(p_lead)):
            t = i / (len(p_lead) - 1)
            lp, tp = Vector(p_lead[i]), Vector(p_trail[i])
            mp = (lp + tp) * 0.5
            th = Vector((0.0, side * 0.004, 0.007)) * ((1.0 - t) ** 0.75 + 0.15)
            rings_p.append([
                bm.verts.new(lp),
                bm.verts.new(lp * 0.65 + tp * 0.35 + th),
                bm.verts.new(mp + th * 0.8),
                bm.verts.new(tp),
                bm.verts.new(mp - th * 0.8),
                bm.verts.new(lp * 0.65 + tp * 0.35 - th),
            ])
        for r0, r1 in zip(rings_p, rings_p[1:]):
            for k in range(6):
                j = (k + 1) % 6
                bm.faces.new((r0[k], r0[j], r1[j], r1[k]))
        tip_c = bm.verts.new(sum((v.co for v in rings_p[-1]), Vector()) / 6.0)
        for k in range(6):
            j = (k + 1) % 6
            bm.faces.new((rings_p[-1][k], rings_p[-1][j], tip_c))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(f"ca_kiem_pec_{tag}")
        bm.to_mesh(me)
        bm.free()
        ob_p = _link_obj(f"ca_kiem_pec_{tag}", me, col, root, mat=m_fin)
        _add_subsurf(ob_p, levels=1)

    # Dramatic gracefully curved crescent tail (upper & lower sickle lobes!)
    _sickle_fin_xz(
        "ca_kiem_tail_top",
        lead_pts=[(-0.355, 0.008), (-0.392, 0.068), (-0.435, 0.138), (-0.482, 0.205), (-0.525, 0.262)],
        trail_pts=[(-0.422, 0.000), (-0.440, 0.055), (-0.466, 0.122), (-0.498, 0.192), (-0.528, 0.258)],
        base_thick=0.010,
        mat_f=m_steel_deep,
    )
    _sickle_fin_xz(
        "ca_kiem_tail_bot",
        lead_pts=[(-0.355, -0.008), (-0.390, -0.064), (-0.432, -0.128), (-0.478, -0.192), (-0.518, -0.242)],
        trail_pts=[(-0.422, 0.000), (-0.440, -0.052), (-0.464, -0.114), (-0.494, -0.180), (-0.520, -0.238)],
        base_thick=0.010,
        mat_f=m_steel_deep,
    )

    def paint(P, N):
        # Rich slate-steel blue back (covering upper ~40% + sword) -> cool metallic silver mid-flank -> warm cream belly!
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        steel_deep = np.array(_rgb(0x3B5980))
        steel = np.array(_rgb(0x5A7AA0))
        silver_cool = np.array(_rgb(0xA6BACF))
        silver_bright = np.array(_rgb(0xD3DFE9))
        cream = np.array(_rgb(0xEAE2D3))

        # Keep the rich steel-blue covering the upper half of the body & the entire sword bill
        z_line = z + 0.032 * _smoothstep(0.14, 0.30, x)
        c = _mix(cream, silver_bright, _smoothstep(-0.062, -0.025, z_line))
        c = _mix(c, silver_cool, _smoothstep(-0.022, 0.012, z_line))
        c = _mix(c, steel, _smoothstep(0.010, 0.032, z_line))
        c = _mix(c, steel_deep, _smoothstep(0.035, 0.068, z_line))
        return c

    return root, paint, 0.0


BUILDERS = {
    "ca-ngu": build_ca_ngu,
    "muc-ong": build_muc_ong,
    "ca-noc": build_ca_noc,
    "ca-duoi": build_ca_duoi,
    "ca-kiem": build_ca_kiem,
}


# ---------------------------------------------------------------------------
# Build, export & preview helpers
# ---------------------------------------------------------------------------
def build_all(out_dir=None, only=None):
    """Build selected (or all) species in a NEW scene, optionally export GLBs, and build a preview scene."""
    names = list(only) if only else list(SPECIES_ORDER)
    prev_name = bpy.context.window.scene.name if bpy.context.window and bpy.context.window.scene else None
    sc = _clear_scene(SCENE_NAME)
    if bpy.context.window:
        bpy.context.window.scene = sc

    extracted = {}
    exported = {}
    for sid in names:
        root, paint, hook_up = BUILDERS[sid](sc.collection)
        arrays = sea_import.extract(root.name, yaw=0.0, hook_up=hook_up, paint=paint)
        # Keep swordfish hook right near mouth (not at tip of sword)
        if sid == "ca-kiem":
            arrays["hook"] = np.array([0.22, 0.0, -0.01])
        extracted[sid] = arrays
        if out_dir:
            os.makedirs(out_dir, exist_ok=True)
            path = os.path.join(out_dir, f"fish-{sid}.glb")
            info = sea_import.write_glb(path, arrays)
            exported[f"fish-{sid}.glb"] = info

    if prev_name and prev_name in bpy.data.scenes and bpy.context.window:
        bpy.context.window.scene = bpy.data.scenes[prev_name]
    return extracted, exported


def _vcol_preview_mat():
    m = bpy.data.materials.get("fish_vcol_preview")
    if m is None:
        m = bpy.data.materials.new("fish_vcol_preview")
        m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.45
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    # sea_import.preview stores sRGB values in Col; convert to linear for accurate EEVEE display
    gam = nt.nodes.new("ShaderNodeGamma")
    gam.inputs["Gamma"].default_value = 2.2
    nt.links.new(vc.outputs["Color"], gam.inputs["Color"])
    nt.links.new(gam.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return m


def build_preview_scene(extracted):
    """Lay out the baked vertex-coloured meshes in a clean studio scene for viewport inspection."""
    sc = _clear_scene(PREVIEW_SCENE_NAME)
    sc.view_settings.view_transform = "Standard"
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = 1600
    sc.render.resolution_y = 900

    # Soft sky background
    world = bpy.data.worlds.get("SeaPreviewWorld") or bpy.data.worlds.new("SeaPreviewWorld")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.72, 0.86, 0.98, 1.0)
        bg.inputs["Strength"].default_value = 0.9
    sc.world = world

    # Sun + soft fill light
    sun_d = bpy.data.lights.new("PreviewSun", type="SUN")
    sun_d.energy = 1.65
    sun_d.color = (1.0, 0.96, 0.90)
    sun = bpy.data.objects.new("PreviewSun", sun_d)
    sun.rotation_euler = (math.radians(48), math.radians(-22), math.radians(32))
    sc.collection.objects.link(sun)

    fill_d = bpy.data.lights.new("PreviewFill", type="SUN")
    fill_d.energy = 0.6
    fill_d.color = (0.82, 0.92, 1.0)
    fill = bpy.data.objects.new("PreviewFill", fill_d)
    fill.rotation_euler = (math.radians(-40), math.radians(25), math.radians(-140))
    sc.collection.objects.link(fill)

    mat = _vcol_preview_mat()
    # Arrange 5 models in 2 rows (3 top, 2 bottom) in 3/4 view
    slots = [
        (-1.25, 0.0, 0.55),
        (0.0, 0.0, 0.55),
        (1.25, 0.0, 0.55),
        (-0.68, 0.0, -0.52),
        (0.68, 0.0, -0.52),
    ]
    for idx, sid in enumerate(extracted.keys()):
        loc = slots[idx] if idx < len(slots) else (idx * 1.2, 0.0, 0.0)
        ob = sea_import.preview(extracted[sid], f"prev_{sid}", sc.collection, location=loc)
        ob.data.materials.append(mat)
        # Slight 3/4 turn so both side profile and dorsal features read clearly
        if sid == "ca-duoi":
            ob.rotation_euler = (math.radians(28), math.radians(10), math.radians(-28))
        else:
            ob.rotation_euler = (math.radians(8), math.radians(-6), math.radians(-24))

    # Orthographic camera facing +Y from -Y
    cam_d = bpy.data.cameras.new("PreviewCam")
    cam_d.type = "ORTHO"
    cam_d.ortho_scale = 3.9
    cam = bpy.data.objects.new("PreviewCam", cam_d)
    cam.location = (0.0, -5.0, 0.05)
    cam.rotation_euler = (math.radians(90), 0.0, 0.0)
    sc.collection.objects.link(cam)
    sc.camera = cam
    return sc


def export_all(out_dir):
    """Entry point used by tools/blender/rebuild.py."""
    _, exported = build_all(out_dir=out_dir)
    return list(exported.keys())
