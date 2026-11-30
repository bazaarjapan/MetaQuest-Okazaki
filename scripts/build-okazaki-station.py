"""Build the JR Okazaki landmark with Blender 5.x in background mode.

Export saved Blender edits to the app (the .blend is only read):
blender -b --factory-startup --python-exit-code 1 -P scripts/build-okazaki-station.py -- --export-edited

Regenerate both the editable model and the GLB from the survey measurements:
blender -b --factory-startup --python-exit-code 1 -P scripts/build-okazaki-station.py -- --rebuild

--blend PATH and --glb PATH override the paths. With no mode, an existing
.blend is exported, or a new one is generated at an unused path. --font PATH
selects the Japanese font used to generate the sign during a rebuild.
"""

import argparse
import json
import math
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--blend", type=Path, default=ROOT / "art" / "okazaki-station.blend")
parser.add_argument("--glb", type=Path, default=ROOT / "public" / "station" / "okazaki-station.glb")
parser.add_argument("--font", type=Path)
mode = parser.add_mutually_exclusive_group()
mode.add_argument("--export-edited", action="store_true", help="Export a saved .blend without changing it.")
mode.add_argument("--rebuild", action="store_true", help="Regenerate the .blend and overwrite it if present.")
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
if args.blend.suffix.lower() != ".blend" or args.glb.suffix.lower() != ".glb":
    parser.error("Expected --blend FILE.blend and --glb FILE.glb.")
ARCHITECTURE = ("Concourse and entrance signs", "East transfer deck", "Platform roofs and edges")
CLOCK = "EastPlazaClock"
manifest = json.loads((ROOT / "public/city/manifest.json").read_text(encoding="utf-8"))
anchor_x, anchor_y, anchor_z = manifest["station"]

# u follows the bridge eastwards, v follows the tracks southwards, h is the
# existing city mesh elevation. Coordinates and bounds were obtained from
# public/city/mesh-1.bin; the GLB origin is the manifest's station marker.
c, s = math.cos(0.06485), math.sin(0.06485)
west_x, west_z = 59.665, 48.14


def world_uv(x, z):
    dx, dz = x - west_x, z - west_z
    return dx * c - dz * s, dx * s + dz * c


def local(point):
    u, v, h = point
    return Vector((west_x + c * u + s * v - anchor_x, anchor_z - (west_z - s * u + c * v), h - anchor_y))


chalk = "D6DADB"
silver = "AFBABB"
light = "F9F2DC"
ink = "293D49"
frame = "405763"
roof = "909C9F"
standing_seam = "B1BAB9"
glass = ("607481", "6C7F89", "7C9DAF", "86A2AF")
deck_glass = "91B6B9"
panel = ("D8DCDC", "C9D0D0", "D4D8D5", "D8DAD4", "CDD2D2")
accent = "EE893F"
sand = "CDAE85"
concourse_floor = 22.13


def rgba(hex_color):
    return tuple(int(hex_color[i : i + 2], 16) / 255 for i in (0, 2, 4)) + (1,)


class Part:
    def __init__(self, name):
        self.name = name
        self.vertices = []
        self.vertex_indices = {}
        self.faces = []
        self.face_keys = set()
        self.colors = []

    def vertex_index(self, point):
        key = tuple(round(value, 6) for value in point)
        if key not in self.vertex_indices:
            self.vertex_indices[key] = len(self.vertices)
            self.vertices.append(local(point))
        return self.vertex_indices[key]

    def face(self, points, color, outward):
        pts = [Vector(p) for p in points]
        if (pts[1] - pts[0]).cross(pts[2] - pts[0]).dot(Vector(outward)) > 0:
            pts.reverse()  # south-positive drafting frame flips Blender's Y
        indices = tuple(self.vertex_index(point) for point in pts)
        key = tuple(sorted(set(indices)))
        if len(key) != len(indices) or key in self.face_keys:
            return
        self.face_keys.add(key)
        self.faces.append(indices)
        self.colors.append(color)

    def prism(self, a, b, color):
        rings = [list(map(Vector, a)), list(map(Vector, b))]
        center = sum(rings[0] + rings[1], Vector()) / (2 * len(a))
        polygons = [rings[0], rings[1]]
        for i in range(len(a)):
            j = (i + 1) % len(a)
            polygons.append((rings[0][i], rings[0][j], rings[1][j], rings[1][i]))
        for poly in polygons:
            self.face(poly, color, sum(poly, Vector()) / len(poly) - center)

    def box(self, u0, u1, v0, v1, h0, h1, color):
        base = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        self.prism([(u, v, h0) for u, v in base], [(u, v, h1) for u, v in base], color)

    def beam(self, a, b, width, depth, color):
        a, b = Vector(a), Vector(b)
        axis = (b - a).normalized()
        seed = Vector((0, 0, 1)) if abs(axis.z) < 0.95 else Vector((0, 1, 0))
        across = axis.cross(seed).normalized() * width / 2
        vertical = axis.cross(across).normalized() * depth / 2
        offsets = [-across - vertical, across - vertical, across + vertical, -across + vertical]
        self.prism([a + d for d in offsets], [b + d for d in offsets], color)

    def object(self, material, glazing=None):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.vertices, [], self.faces)
        mesh.update()
        colors = mesh.color_attributes.new(name="Paint", type="BYTE_COLOR", domain="CORNER")
        palette = {key: rgba(key) for key in set(self.colors)}
        for poly, key in zip(mesh.polygons, self.colors):
            for i in poly.loop_indices:
                colors.data[i].color_srgb = palette[key]
        mesh.color_attributes.active_color = colors
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        mesh.materials.append(material)
        if glazing is not None:
            mesh.materials.append(glazing)
            glass_colors = {*glass, deck_glass, "AEC5CE"}
            for poly, key in zip(mesh.polygons, self.colors):
                poly.material_index = int(key in glass_colors)
        return obj


def section(part, start, end, profile, color):
    part.prism([(start, v, h) for v, h in profile], [(end, v, h) for v, h in profile], color)


def roof_cap(part, start, end, center, halfwidth, base, rise):
    profile = [
        (center - halfwidth, base),
        (center + halfwidth, base),
        (center + halfwidth, base + 0.18),
        (center, base + rise),
        (center - halfwidth, base + 0.18),
    ]
    section(part, start, end, profile, roof)
    for side in (-1, 1):
        v = center + side * halfwidth
        part.box(start, end, v - 0.07, v + 0.07, base - 0.13, base + 0.1, ink)
    part.box(
        start, end, center - 0.085, center + 0.085, base + rise - 0.04, base + rise + 0.07, standing_seam
    )


def wall_u(part, u, left, right, bottom, top, side, color):
    part.face([(u, left, bottom), (u, right, bottom), (u, right, top), (u, left, top)], color, (side, 0, 0))


def wall_v(part, v, start, end, bottom, top, side, color):
    part.face([(start, v, bottom), (end, v, bottom), (end, v, top), (start, v, top)], color, (0, side, 0))


def cladding(part, u, left, right, bottom, top, side):
    # Panels sit just above the seam-colored backing, without a texture atlas.
    wall_u(part, u, left, right, bottom, top, side, "9CA3A3")
    columns = max(1, round((right - left) / 1.33))
    rows = max(1, round((top - bottom) / 1.14))
    for column in range(columns):
        a = left + (right - left) * column / columns
        b = left + (right - left) * (column + 1) / columns
        for row in range(rows):
            low = bottom + (top - bottom) * row / rows
            high = bottom + (top - bottom) * (row + 1) / rows
            tone = panel[(column + row * 3) % len(panel)]
            wall_u(part, u + .014 * side, a + .017, b - .017, low + .015, high - .015, side, tone)


def bay_u(part, u, left, right, bottom, top, side):
    wall_u(part, u, left, right, bottom, top, side, ink)
    mid = (left + right) / 2
    rail = bottom + (top - bottom) * .59
    for a, b in ((left + .11, mid - .035), (mid + .035, right - .11)):
        wall_u(part, u + .018 * side, a, b, bottom + .10, rail - .04, side, glass[0])
        wall_u(part, u + .018 * side, a, b, rail + .04, top - .10, side, glass[2])


def stairs_v(part, u0, u1, start, end, low, high, steps, escalator=False):
    # Individual walk surfaces and risers leave the space beneath open.
    profile = [(start + (end - start) * i / steps, low + (high - low) * i / steps)
               for i in range(steps + 1)]
    for (v0, h0), (v1, h1) in zip(profile, profile[1:]):
        tread = "5A6669" if escalator else "8B9697"
        part.face([(u0, v0, h0), (u1, v0, h0), (u1, v1, h0), (u0, v1, h0)], tread, (0, 0, 1))
        part.face([(u0, v1, h0), (u1, v1, h0), (u1, v1, h1), (u0, v1, h1)],
                  "636F73", (0, 1 if start > end else -1, 0))
    for u in (u0 + .065, u1 - .065):
        part.beam((u, start, low - .14), (u, end, high - .14), .16, .39, "939B98")
        part.beam((u, start, low + 1.03), (u, end, high + 1.03), .08, .08, ink if escalator else silver)
        if escalator:
            part.face([(u, start, low + .12), (u, end, high + .12), (u, end, high + .94), (u, start, low + .94)],
                      glass[1], (1 if u > (u0 + u1) / 2 else -1, 0, 0))
        for i in range(5):
            t = i / 4
            v, h = start + (end - start) * t, low + (high - low) * t
            part.box(u - .035, u + .035, v - .035, v + .035, h, h + 1.04, frame)
    section(part, u0, u1, [(start, low - .18), (end, high - .18),
                           (end, high - .38), (start, low - .38)], "737A77")


def bridge(part):
    # Surveyed bridge span. The lower dark girders and floor leave the tracks open.
    part.box(4.5, 83.8, -5.99, 5.16, 20.88, 21.55, "514B46")
    part.box(4.5, 83.81, -5.94, 5.11, 21.54, concourse_floor, "A6ADAA")
    part.box(4.5, 76.8, -5.91, 5.09, 21.56, 27.0, "C3C5C0")
    for side, edge in ((-1, -5.94), (1, 5.12)):
        v = edge + side * .11
        part.box(8.3, 83.92, v - .08, v + .08, 21.13, 21.85, "6D6861")
        part.box(8.3, 83.92, v - .09, v + .09, 25.56, 27.0, chalk)
        for i in range(29):
            start = 8.4 + i * 2.594
            end = start + 2.48
            wall_v(part, v, start, end, 22.08, 25.55, side, ink)
            for a, b in ((start + .10, start + 1.18), (start + 1.25, end - .10)):
                wall_v(part, v + side * .018, a, b, 22.22, 24.22, side, glass[i % 2])
                wall_v(part, v + side * .018, a, b, 24.31, 25.44, side, glass[2 + i % 2])
            wall_v(part, v + side * .016, end, end + .11, 21.83, 27.0, side, silver)
        for u in (18.6, 40.3, 58.8, 73.0):
            part.box(u - .31, u + .31, edge - .32, edge + .32, 16.00, 21.38, "8A9391")
    roof_cap(part, 7.85, 82.9, -.45, 5.90, 27.01, 1.30)
    for u in range(9, 83, 2):
        for edge in (-6.35, 5.45):
            part.beam((u, edge, 27.18), (u, -.45, 28.34), .047, .042, standing_seam)
    for start in (27.0, 51.2, 69.4):
        part.box(start, start + 3.46, -.83, .53, 28.01, 28.73, frame)
        part.box(start - .05, start + 3.51, -.89, .60, 28.72, 28.8, silver)


def west_pavilion(part, kanji):
    front = -.25
    # The west entrance has a wide window band below a louvred gable.
    part.box(front, 8.48, -9.53, 9.55, 20.62, 27.04, chalk)
    roof_cap(part, -.49, 8.65, .02, 9.64, 27.03, 2.32)
    cladding(part, front - .018, -9.52, 9.54, 20.62, 23.76, -1)
    cladding(part, front - .021, -9.52, 9.54, 26.05, 27.03, -1)
    for v0, v1 in ((-8.82, -6.63), (-6.10, -3.67), (-3.14, -.743),
                   (-.23, 2.23), (2.75, 5.27), (5.80, 8.78)):
        bay_u(part, front - .045, v0, v1, 23.77, 26.04, -1)
    for v in (-6.35, -3.4, -.48, 2.49, 5.53):
        part.box(front - .23, front - .02, v - .13, v + .13, 23.64, 26.12, silver)
    wall_u(part, front - .29, -1.42, 1.46, 27.05, 28.22, -1, ink)
    for i in range(9):
        h = 27.10 + i * .127
        wall_u(part, front - .31, -1.38, 1.42, h, h + .046, -1, "8E9695")
    text_face(part, "岡崎駅", front - .071, .16, 26.55, .81, -1, kanji, "565C60")

    for a, b in ((-9.46, -7.48), (-2.11, -.58), (5.78, 9.47)):
        part.box(.52, 3.27, a, b, 16.13, 20.64, chalk)
        cladding(part, .50, a, b, 16.25, 20.53, -1)
    part.box(.32, 5.12, -9.42, 9.44, 20.33, 20.60, "4D5656")
    part.box(.96, 1.14, -7.45, 5.76, 16.19, 16.42, "919695")
    for side in (-1, 1):
        wing_start = 9.06 * side
        wing_end = 23.5 * side
        wing = [(wing_start, 22.64), (wing_end, 16.27), (wing_end, 19.68), (wing_start, 26.85)]
        for low, high in ((2.22, 2.59), (7.98, 8.34)):
            section(part, low, high, wing, chalk)
        roof_edge = [(wing_start, 26.57), (wing_end, 19.4), (wing_end, 19.68), (wing_start, 26.85)]
        section(part, 2.22, 8.34, roof_edge, chalk)
        stairs_v(part, 2.77, 7.79, wing_end, wing_start, 16.37, 22.02, 35)
        for i in range(7):
            t0 = .06 + i * .128
            t1 = t0 + .092
            a, b = wing_start + (wing_end - wing_start) * t0, wing_start + (wing_end - wing_start) * t1
            h0, h1 = 25.98 - 7.17 * t0, 25.98 - 7.17 * t1
            part.face([(2.205, a, h0), (2.205, b, h1), (2.205, b, h1 - 1.21), (2.205, a, h0 - 1.21)], ink, (-1, 0, 0))
            part.face([(2.188, a, h0 - .13), (2.188, b, h1 - .13), (2.188, b, h1 - 1.08), (2.188, a, h0 - 1.08)],
                      glass[i % 4], (-1, 0, 0))
            top_a, top_b = h0 + .91, h1 + .91
            part.face([(4.18, a, top_a), (6.42, a, top_a), (6.42, b, top_b), (4.18, b, top_b)],
                      glass[2], (0, 0, 1))
            part.beam((4.18, a, top_a + .015), (6.42, a, top_a + .015), .075, .075, silver)
        part.beam((2.24, wing_start, 26.9), (2.24, wing_end, 19.72), .14, .13, standing_seam)
        for i in range(4):
            a, b = sorted((wing_end + side * (.31 + i * .33), wing_end + side * (.67 + i * .33)))
            part.box(2.52, 8.04, a, b, 16.17, 16.37 - .037 * i, "919797")
    canopy(part, -2.44, 2.09, -13.6, 13.6, 19.79, .29)
    for v in (-12.6, -8.1, -3.6, .9, 5.4, 9.9, 13.02):
        part.box(-2.26, -2.03, v - .105, v + .105, 16.18, 19.96, "899493")
    shelter_v(part, -2.60, 1.9, -34.4, -13.38, 16.23, 19.28, .32)


def east_pavilion(part, kanji):
    front, center = 84.47, -.43
    for v0, v1 in ((-6.30, -3.49), (2.39, 5.46)):
        part.box(76.8, front, v0, v1, 21.12, 27.13, chalk)
        cladding(part, front + .035, v0 + .01, v1 - .01, 21.35, 22.92, 1)
    part.box(76.8, front, -3.49, 2.39, 24.95, 27.13, chalk)
    part.box(83.8, 84.90, -3.49, 2.39, 21.52, concourse_floor, "A6ADAA")
    wall_u(part, 76.82, -3.49, 2.39, concourse_floor, 24.96, 1, ink)
    part.box(84.07, 84.54, -3.53, 2.43, 24.81, 25.00, "6D7779")
    cladding(part, front + .039, -6.29, 5.45, 26.16, 27.12, 1)
    for v0, v1 in ((-5.72, -3.63), (2.55, 4.88)):
        bay_u(part, front + .055, v0, v1, 22.94, 26.15, 1)
    shell = [(-6.42, 27.05), (5.55, 27.05), (5.55, 28.21), (center, 30.49), (-6.42, 28.21)]
    section(part, 80.60, front + .14, shell, "707E84")
    for (a, h0), (b, h1) in zip(shell[2:], shell[3:]):
        part.beam((front + .18, a, h0), (front + .18, b, h1), .16, .14, silver)
    radius, bottom = 2.52, 27.26
    face_u = front + .16
    arc = [(face_u, center + radius * math.cos(i * math.pi / 16), bottom + radius * math.sin(i * math.pi / 16))
           for i in range(17)]
    for i, (a, b) in enumerate(zip(arc, arc[1:])):
        part.face([(face_u, center, bottom), a, b], glass[(i // 4) % 4], (1, 0, 0))
        part.beam(a, b, .092, .08, ink)
    part.beam(arc[0], arc[-1], .101, .088, ink)
    for i in (4, 8, 12):
        part.beam((face_u + .048, center, bottom), arc[i], .096, .08, ink)

    # East's station lettering sits on its own low louvred stair canopy.
    for v0, v1 in ((-5.97, -4.32), (3.14, 5.38)):
        part.box(79.65, 84.15, v0, v1, 16.36, 21.23, chalk)
        cladding(part, 84.165, v0, v1, 16.45, 21.16, 1)
    for u in (78.08, 82.67):
        stair_end = 5.2
        stairs_v(part, u - 1.5, u + 1.49, 20.3, stair_end, 16.45, concourse_floor, 35, escalator=u > 80)
    for u in (76.41, 79.92, 81.07, 84.34):
        part.beam((u, 19.65, 19.11), (u, 5.2, 25.19), .21, .20, silver)
        part.box(u - .11, u + .11, 19.51, 19.77, 16.37, 19.19, frame)
    for i in range(9):
        a, b = 5.25 + i * 1.59, 5.25 + (i + 1) * 1.59
        h0, h1 = 25.22 - (a - 5.2) * .418, 25.22 - (b - 5.2) * .418
        part.face([(76.45, a, h0), (84.30, a, h0), (84.30, b, h1), (76.45, b, h1)],
                  glass[2] if i % 3 else standing_seam, (0, 0, 1))
        part.beam((76.41, a, h0 + .032), (84.34, a, h0 + .032), .075, .06, silver)
    canopy(part, 83.96, 88.32, 6.52, 18.83, 20.18, .84)
    for i in range(5):
        h = 20.02 + i * .14
        wall_u(part, 88.35, 6.55, 18.80, h, h + .076, 1, silver)
    part.box(88.38, 88.54, 7.29, 18.09, 20.76, 22.19, "F2F1E9")
    text_face(part, "JR", 88.557, 16.9, 21.47, .72, 1, None, "D96C26")
    text_face(part, "岡崎駅", 88.558, 12.56, 21.61, .77, 1, kanji)
    text_face(part, "OKAZAKI STATION", 88.557, 12.56, 21.06, .255, 1, None)
    text_face(part, "愛知環状鉄道", 88.557, 8.64, 21.18, .25, 1, kanji, "285682")
    for v in (6.61, 18.7):
        round_post(part, 87.96, v, .23, 16.37, 20.42, frame)
    shelter_v(part, 85.84, 88.56, 2.99, 69.53, 16.43, 19.52, .08)


def canopy(part, start, end, left, right, bottom, rise):
    center, radius = (left + right) / 2, (right - left) / 2
    arc = [(center + radius * t, bottom + rise * (1 - t * t)) for t in (-1, -.75, -.5, -.25, 0, .25, .5, .75, 1)]
    for (a, h0), (b, h1) in zip(arc, arc[1:]):
        part.face([(start, a, h0), (end, a, h0), (end, b, h1), (start, b, h1)], "B8C1C2", (0, 0, 1))
        part.face([(start, a, h0 - .10), (end, a, h0 - .10), (end, b, h1 - .10), (start, b, h1 - .10)],
                  "727B78", (0, 0, -1))
        for u in (start, end):
            part.beam((u, a, h0 - .04), (u, b, h1 - .04), .105, .15, silver)


def shelter_v(part, u0, u1, v0, v1, ground, eave, rise):
    mid = (u0 + u1) / 2
    for a, ha, b, hb in ((u0, eave, mid, eave + rise), (mid, eave + rise, u1, eave)):
        part.prism([(a, v0, ha - .13), (a, v1, ha - .13), (b, v1, hb - .13), (b, v0, hb - .13)],
                   [(a, v0, ha), (a, v1, ha), (b, v1, hb), (b, v0, hb)], "B9BFC0")
    bays = max(1, round((v1 - v0) / 4.7))
    for u in (u0 + .17, u1 - .17):
        for i in range(bays + 1):
            v = v0 + .24 + (v1 - v0 - .48) * i / bays
            part.box(u - .075, u + .075, v - .075, v + .075, ground, eave, "778481")
    part.box(u0, u1, v0, v1, ground - .06, ground + .09, "A9AEAA")


def text_face(part, value, u, v, h, height, sign, font, color=ink):
    curve = bpy.data.curves.new("Station sign typesetting", "FONT")
    curve.body = value
    if font:
        curve.font = font
    curve.resolution_u = 2
    obj = bpy.data.objects.new("Temporary lettering", curve)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.update()
    mesh = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    mesh.calc_loop_triangles()
    points = [vert.co.copy() for vert in mesh.vertices]
    if not points:
        raise RuntimeError(f"Could not typeset {value}")
    xs, ys = [p.x for p in points], [p.y for p in points]
    scale = height / (max(ys) - min(ys))
    mid_x, mid_y = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    vertices = [(u, v - sign * (p.x - mid_x) * scale, h + (p.y - mid_y) * scale) for p in points]
    for tri in mesh.loop_triangles:
        part.face([vertices[i] for i in tri.vertices], color, (sign, 0, 0))
    obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh_clear()
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.curves.remove(curve)


def deck_rail(part, a, b, floor, color):
    a, b = Vector(a), Vector(b)
    axis = b - a
    sections = max(1, round(axis.length / 1.85))
    for i in range(sections):
        p, q = a + axis * (i / sections), a + axis * ((i + 1) / sections)
        across = Vector((axis.y, -axis.x)).normalized()
        part.prism(
            [(*r, floor + .10) for r in (p, q, q + across * .04, p + across * .04)],
            [(*r, floor + .80) for r in (p, q, q + across * .04, p + across * .04)],
            color,
        )
        part.box(p.x - .037, p.x + .037, p.y - .037, p.y + .037, floor, floor + 1.26, frame)
    for h in (floor + .82, floor + 1.24):
        part.beam((*a, h), (*b, h), .065, .058, silver)


def transfer_deck(part):
    # Main span and the two surveyed south stair/elevator landings.
    start, end, floor = 84.87, 127.08, concourse_floor
    left, right = -3.49, 2.39
    sidewalks = [(start, end, left, right), (97.98, 101.02, right, 5.24),
                 (119.60, 123.97, right, 5.24), (98.27, 101.47, -8.91, left)]
    for u0, u1, v0, v1 in sidewalks:
        part.box(u0, u1, v0, v1, floor - .89, floor, "BDC0BA")
        for side, v in ((-1, v0), (1, v1)):
            wall_v(part, v + side * .018, u0, u1, floor - .64, floor - .51, side, "8A9495")
    deck_rail(part, (start, left), (98.27, left), floor, deck_glass)
    deck_rail(part, (101.47, left), (end, left), floor, deck_glass)
    for u0, u1 in ((start, 97.98), (101.02, 119.60), (123.97, end)):
        deck_rail(part, (u0, right), (u1, right), floor, deck_glass)
    for u0, u1, v0, v1 in sidewalks[1:]:
        near, far = (v0, v1) if v0 >= 0 else (v1, v0)
        deck_rail(part, (u0, near), (u0, far), floor, deck_glass)
        deck_rail(part, (u1, near), (u1, far), floor, deck_glass)
    part.box(start + .2, end - .2, -.72, -.49, floor + .008, floor + .028, "DDB969")
    for u in range(86, 127, 2):
        part.face([(u, left + .14, floor + .015), (u + .33, left + .14, floor + .015),
                   (u + .33, right - .13, floor + .015), (u, right - .13, floor + .015)],
                  "A3A8A6", (0, 0, 1))

    roof_profile = [(v, floor + rise) for v, rise in
                    ((-3.14, 2.77), (-2.46, 3.03), (-1.52, 3.27),
                     (-.54, 3.36), (.42, 3.27), (1.36, 3.03), (2.04, 2.77))]
    for i, ((a, h0), (b, h1)) in enumerate(zip(roof_profile, roof_profile[1:])):
        color = roof if i in (0, 2, 3, 5) else "AEC5CE"
        part.face([(start, a, h0), (end, a, h0), (end, b, h1), (start, b, h1)], color, (0, 0, 1))
        part.face([(start, a, h0 - .07), (end, a, h0 - .07), (end, b, h1 - .07), (start, b, h1 - .07)],
                  color, (0, 0, -1))
    for i in range(10):
        u = start + .24 + (end - start - .48) * i / 9
        for (a, h0), (b, h1) in zip(roof_profile, roof_profile[1:]):
            part.beam((u, a, h0 - .07), (u, b, h1 - .07), .10, .15, silver)
        for v in (-3.14, 2.04):
            part.box(u - .075, u + .075, v - .075, v + .075, floor, floor + 2.80, chalk)
    for u in (87.1, 98.94, 111.43):
        round_post(part, u, -.52, .37, 16.40, floor - .48, "7B8585")
        part.box(u - .51, u + .51, -1.08, .04, 16.41, 16.60, "9CA3A3")
    for u0, u1 in ((98.21, 100.84), (120.36, 123.65)):
        stairs_v(part, u0, u1, 22.24, 5.11, 16.54, floor, 36)
    # Glass lift enclosures at the mapped east end, with recessed glazing.
    for u, v in ((100.02, -7.1), (124.23, 4.84)):
        part.box(u - 1.19, u + 1.19, v - 1.16, v + 1.16, 16.44, 24.1, silver)
        for side in (-1, 1):
            front = u + side * 1.203
            wall_u(part, front, v - .95, v + .95, 16.72, 23.92, side, ink)
            for i in range(4):
                h = 16.86 + i * 1.755
                wall_u(part, front + side * .017, v - .86, v + .86, h, h + 1.67, side, glass[2 + i % 2])
        part.box(u - 1.28, u + 1.28, v - 1.25, v + 1.25, 24.08, 24.30, roof)


def round_post(part, u, v, radius, bottom, top, color):
    ring = [(u + radius * math.cos(i * math.tau / 12), v + radius * math.sin(i * math.tau / 12))
            for i in range(12)]
    part.prism([(x, y, bottom) for x, y in ring], [(x, y, top) for x, y in ring], color)


def platform_cap(part, start, end, width, base):
    # The PLATEAU LoD1 platform roofs appear as slender prisms. The cap and
    # shadow fascia follow each individual axis and stop at its footprint ends.
    a = Vector(world_uv(*start))
    b = Vector(world_uv(*end))
    axis = (b - a).normalized()
    side = Vector((-axis.y, axis.x))
    profile = [
        (-width / 2, base),
        (width / 2, base),
        (width / 2, base + 0.17),
        (0, base + 0.62),
        (-width / 2, base + 0.17),
    ]

    def ring(pos):
        return [(*tuple(pos + offset * side), h) for offset, h in profile]

    part.prism(ring(a), ring(b), roof)
    for sign in (-1, 1):
        offset = sign * width / 2 * side
        part.beam((*tuple(a + offset), base + 0.04), (*tuple(b + offset), base + 0.04), 0.11, 0.18, frame)
    for i in range(1, int((b - a).length / 4)):
        r = a + axis * (i * 4)
        for sign in (-1, 1):
            tip = r + side * (sign * width / 2)
            part.beam((*tuple(r), base + 0.65), (*tuple(tip), base + 0.2), 0.065, 0.065, standing_seam)


def plaza_clock(part):
    # Surveyed traffic island, clear of the surrounding streets and buildings.
    u, v = world_uv(163, -4)
    part.box(u - 0.81, u + 0.81, v - 1.18, v + 1.18, 16.54, 16.83, sand)
    part.box(u - 0.24, u + 0.24, v - 0.80, v + 0.80, 16.81, 22.85, ink)
    for sign in (-1, 1):
        front = u + sign * 0.258
        part.face(
            [
                (front, v - 0.61, 17.08),
                (front, v + 0.61, 17.08),
                (front, v + 0.61, 21.0),
                (front, v - 0.61, 21.0),
            ],
            chalk,
            (sign, 0, 0),
        )
        part.box(front - 0.02, front + 0.02, v - 0.57, v + 0.57, 20.66, 20.8, accent)
        # The actual clock has a circular analogue dial set in a dark frame.
        mid = 21.90
        circle = [
            (front, v + 0.59 * math.cos(i * math.tau / 32), mid + 0.59 * math.sin(i * math.tau / 32))
            for i in range(32)
        ]
        part.face(circle, light, (sign, 0, 0))
        for i in range(12):
            angle = i * math.tau / 12

            def mark(r):
                return (front + sign * 0.024, v + r * math.sin(angle), mid + r * math.cos(angle))

            part.beam(mark(0.48), mark(0.54), 0.032, 0.030, frame)
        for angle, r in [(math.radians(308), 0.31), (math.radians(62), 0.42)]:
            part.beam(
                (front + sign * 0.05, v, mid),
                (front + sign * 0.05, v + r * math.sin(angle), mid + r * math.cos(angle)),
                0.060,
                0.060,
                ink,
            )


def platform_sides(part, footprint, roof_h, ground):
    outline = [Vector(world_uv(x, z)) for x, z in footprint]
    edges = list(zip(outline, outline[1:] + outline[:1]))
    winding = 1 if sum(a.x * b.y - a.y * b.x for a, b in edges) > 0 else -1
    for a, b in edges:
        axis = (b - a).normalized()
        length = (b - a).length
        outward = Vector((axis.y, -axis.x)) * winding

        def band(start, end, bottom, top, offset, color):
            p = a + start * axis + offset * outward
            q = a + end * axis + offset * outward
            part.face([(*p, bottom), (*q, bottom), (*q, top), (*p, top)], color, (*outward, 0))

        # Existing low LoD1 solids use the game's generic office-window shader.
        # Cap their vertical sides with shaded waiting bays and a raised kerb.
        band(-0.03, length + 0.03, ground - 0.08, roof_h, 0.08, "546C73")
        band(-0.035, length + 0.035, roof_h - 0.55, roof_h, 0.10, ink)
        band(-0.035, length + 0.035, ground - 0.07, ground + 0.72, 0.11, "8B9899")
        band(-0.04, length + 0.04, ground + 0.72, ground + 0.85, 0.12, "E5CA80")
        bays = max(1, round(length / 5.5))
        for j in range(bays):
            low = j * length / bays
            band(low, min(low + 0.18, length), ground + 0.85, roof_h - 0.19, 0.13, silver)


def reference_city(material):
    # Include a bounded, selectable-in-the-Outliner survey context only in the
    # editable file, so the .blend opens with the same ground and building mass.
    for entry in manifest["parts"]:
        if entry["name"] not in ("Mesh-001", "Mesh-004"):
            continue
        count = entry["vertices"]
        raw = (ROOT / "public/city" / entry["file"]).read_bytes()
        xyz = list(struct.iter_unpack("<3f", raw[: count * 12]))
        faces = struct.iter_unpack("<3I", raw[count * 32 : count * 32 + entry["indices"] * 4])
        city = Part(entry["name"])
        for ids in faces:
            verts = [xyz[i] for i in ids]
            if not all(15 < x < 202 and -51 < z < 182 for x, y, z in verts):
                continue
            points = [(*world_uv(x, z), y) for x, y, z in verts]
            city.faces.append(tuple(city.vertex_index(p) for p in points))
            if entry["name"] == "Mesh-004":
                city.colors.append("B3BC9D")
            elif max(p[2] for p in points) - min(p[2] for p in points) < 0.05:
                city.colors.append("A5ADA9")
            else:
                city.colors.append("BFC4BE")
        obj = city.object(material)
        obj.name = f"PLATEAU 2020 · {entry['name']}"
        obj.hide_select = True
        if entry["name"] == "Mesh-001":
            obj.hide_set(True)


def build_editable_source():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    font_paths = [
        args.font,
        Path("C:/Windows/Fonts/YuGothB.ttc"),
        Path("C:/Windows/Fonts/NotoSansJP-VF.ttf"),
        Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"),
        Path("/System/Library/Fonts/ヒラギノ角ゴシック W4.ttc"),
    ]
    font_path = next((p for p in font_paths if p and p.is_file()), None)
    if not font_path:
        raise FileNotFoundError("Supply a Japanese typeface with --font for the 岡崎駅 station sign.")
    kanji = bpy.data.fonts.load(str(font_path))
    material = paint_material("Painted aluminum and masonry", .70, .04)
    glazing = paint_material("Tinted reflective glazing", .25, .18)
    concourse = Part(ARCHITECTURE[0])
    bridge(concourse)
    west_pavilion(concourse, kanji)
    east_pavilion(concourse, kanji)
    deck = Part(ARCHITECTURE[1])
    transfer_deck(deck)
    platforms = Part(ARCHITECTURE[2])
    for start, end, width, h in [
        ((80.8, 13.03), (82.62, 40.49), 5.45, 19.73),
        ((94.23, 12.16), (95.93, 39.76), 5.27, 20.14),
        ((109.16, -28.41), (113.72, 38.34), 6.04, 20.16),
        ((103.21, -35.09), (108.38, 38.70), 4.77, 20.36),
        ((84.73, 76.95), (91.05, 171.38), 4.45, 19.12),
    ]:
        platform_cap(platforms, start, end, width, h)
    for footprint, roof_h, ground in [
        ([(85.33, 40.53), (80.07, 40.87), (78.14, 13.01), (83.38, 12.65)], 19.69, 15.91),
        ([(98.65, 39.66), (93.2, 40.02), (91.62, 12.15), (96.79, 11.85)], 20.1, 15.9),
        ([(116.79, 38.48), (110.77, 38.87), (106.11, -28.44), (112.13, -28.86)], 20.12, 15.95),
        (
            [(106.11, -28.44), (105.63, -35.41), (100.91, -35.08), (106.09, 39.18), (110.77, 38.87)],
            20.32,
            15.91,
        ),
        (
            [
                (89.19, 104.17),
                (87.9, 104.26),
                (87.78, 100.54),
                (84.71, 100.76),
                (85.12, 107.27),
                (85.19, 108.44),
                (89.44, 108.19),
                (93.39, 171.49),
                (88.94, 171.81),
                (81.18, 53.99),
                (83.57, 53.83),
                (85.7, 76.66),
                (87.47, 76.62),
            ],
            19.08,
            15.63,
        ),
    ]:
        platform_sides(platforms, footprint, roof_h, ground)
    clock = Part(CLOCK)
    plaza_clock(clock)
    concourse.object(material, glazing)["replacesPlateauStation"] = True
    deck.object(material, glazing)
    platforms.object(material)
    clock.object(material)
    reference_city(material)
    bpy.context.scene["Survey reference"] = manifest["source"]
    bpy.context.scene["Survey source"] = "https://www.mlit.go.jp/plateau/"
    bpy.context.scene["Facade reference"] = "https://machi-ga.com/23_aichi/okazaki-okazakist.html"
    bpy.context.scene["Deck reference"] = "https://www.city.okazaki.lg.jp/shisei/machi/1005061/1002812/1002829/1002846/1002845.html"
    bpy.context.scene["Design analysis"] = "Gemini 4 Carbon compared six exterior photographs. Geometry follows the PLATEAU survey."
    bpy.data.fonts.remove(kanji)
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            area.spaces.active.shading.color_type = "VERTEX"
            area.spaces.active.overlay.show_overlays = False
            region = area.spaces.active.region_3d
            region.view_distance = 122
            region.view_rotation = Vector((-1, -0.85, -0.65)).to_track_quat("-Z", "Y")
            region.view_location = (7, 6, 5)
    args.blend.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(args.blend.resolve()), compress=True)


def paint_material(name, roughness, metallic):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.use_backface_culling = True
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    color = material.node_tree.nodes.new("ShaderNodeVertexColor")
    color.layer_name = "Paint"
    material.node_tree.links.new(color.outputs["Color"], bsdf.inputs["Base Color"])
    return material


def export_landmark():
    authored = []
    for name in (*ARCHITECTURE, CLOCK):
        obj = bpy.context.view_layer.objects.get(name)
        if obj is None or obj.type != "MESH":
            raise ValueError(f"Expected a mesh named {name!r} in the current view layer.")
        authored.append(obj)
    if bpy.context.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in authored:
        obj.hide_viewport = obj.hide_select = False
        obj.hide_set(False)
        # Mesh joins discard modifiers on all but the active object. Bake the
        # evaluated edit in memory before batching the architecture for WebXR.
        if obj.modifiers or obj.data.shape_keys:
            evaluated = obj.evaluated_get(depsgraph)
            mesh = bpy.data.meshes.new_from_object(
                evaluated, preserve_all_data_layers=True, depsgraph=depsgraph
            )
            obj.modifiers.clear()
            obj.data = mesh
    for obj in authored[:-1]:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = authored[0]
    bpy.ops.object.join()
    bpy.context.view_layer.objects.active.name = "StationArchitecture"
    bpy.context.view_layer.objects.active.data.name = "StationArchitecture"
    authored[-1].select_set(True)
    args.glb.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(args.glb.resolve()),
        export_format="GLB",
        export_extras=True,
        use_selection=True,
        export_vertex_color="MATERIAL",
        export_animations=False,
        export_texcoords=False,
        export_cameras=False,
        export_lights=False,
    )


if args.export_edited or (args.blend.is_file() and not args.rebuild):
    bpy.ops.wm.open_mainfile(filepath=str(args.blend.resolve()), load_ui=False, use_scripts=False)
else:
    build_editable_source()
export_landmark()
