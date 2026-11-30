"""Photo-referenced outdoor landmarks at Okazaki Castle Park, in metres.

Official park photographs and measurements: https://okazaki-kanko.jp/okazaki-park/
The seasonal wisteria study: https://okazaki-kanko.jp/point/32
Scene coordinates and grades are specified separately in okazaki-park-layout.json.
"""

import argparse
from dataclasses import dataclass
import json
from math import cos, hypot, pi, sin
from pathlib import Path
from random import Random
import sys

import bpy
SCRIPT = Path(__file__).resolve()
ROOT = next(parent for parent in SCRIPT.parents if (parent / "scripts/lib/blender_mesh.py").is_file())
sys.path.insert(0, str(ROOT / "scripts/lib"))
sys.dont_write_bytecode = True
from blender_mesh import Part, export_landmark_asset, paint_material


@dataclass(frozen=True)
class Frame:
    x: float
    z: float
    dx: float
    dz: float

    @classmethod
    def at(cls, center, axis):
        length = hypot(*axis)
        return cls(center[0], center[1], axis[0] / length, axis[1] / length)

    def point(self, u, v, h):
        return (self.x + self.dx * u - self.dz * v,
                self.z + self.dz * u + self.dx * v, h)

    def normal(self, u, v):
        return (self.dx * u - self.dz * v, self.dz * u + self.dx * v, 0)


def tile(part, frame, corners, color, normal):
    part.face([frame.point(*p) for p in corners], color, normal)


def block(part, frame, u0, u1, v0, v1, low, high, color):
    corners = ((u0, v0), (u1, v0), (u1, v1), (u0, v1))
    part.prism([frame.point(*p, low) for p in corners],
               [frame.point(*p, high) for p in corners], color)


def beam(part, frame, a, b, width, depth, color):
    part.beam(frame.point(*a), frame.point(*b), width, depth, color)


def slender_post(part, frame, u, v, bottom, top, r0, r1, color, sides=6):
    ring = [(cos(i * 2 * pi / sides), sin(i * 2 * pi / sides)) for i in range(sides)]
    part.prism([frame.point(u + r0 * x, v + r0 * z, bottom) for x, z in ring],
               [frame.point(u + r1 * x, v + r1 * z, top) for x, z in ring], color)


GATE_GRANITE = ("BCBAAD", "C9C6BA", "ABAFA9", "B6B9B0", "CDC9BE", "A8ACA7", "D5D0C3")
MOAT_GRANITE = ("8C907D", "A2A393", "949689", "747C6F", "A6A391", "81867B", "939686")
ROOF = ("4B515B", "525864", "565D69", "454E59", "58616B", "4F5662")


def stonework(part, quad, normal, width, height, seed, palette):
    """Make shared, shifted courses of cut masonry over a supporting surface."""
    rng = Random(seed)
    columns = max(2, round(width / .86))
    rows = max(2, round(height / .60))
    nodes = [[(max(0, min(1, (col + (rng.uniform(-.27, .27) if 0 < col < columns else 0)) / columns)),
               max(0, min(1, (row + (rng.uniform(-.26, .26) if 0 < row < rows else 0)) / rows)))
              for col in range(columns + 1)] for row in range(rows + 1)]
    for j in range(rows):
        for i in range(columns):
            cell = [nodes[j][i], nodes[j][i + 1], nodes[j + 1][i + 1], nodes[j + 1][i]]
            cu, cv = (sum(q[k] for q in cell) / 4 for k in (0, 1))
            grain = rng.uniform(.014, .045)
            corners = [quad(cu + (u - cu) * .968, cv + (v - cv) * .952) for u, v in cell]
            faces = [[p[k] + normal[k] * grain for k in range(3)] for p in corners]
            part.face(faces, rng.choice(palette), normal)


def gate_pier(part, frame, base, side):
    # The outer cheeks taper, with separate perpendicular jambs inside the gate.
    def corner(index, t):
        inner, outer, depth = 2.46 + .19 * t, 8.18 - 1.63 * t, 3.13 - .51 * t
        u, v = [(inner, -depth), (outer, -depth), (outer, depth), (inner, depth)][index]
        return frame.point(side * u, v, base - .16 + 4.33 * t)

    part.prism([corner(i, 0) for i in range(4)], [corner(i, 1) for i in range(4)], "9D9C91")
    normals = [frame.normal(0, -1), frame.normal(side, 0), frame.normal(0, 1), frame.normal(-side, 0)]
    for i, normal in enumerate(normals):
        i1 = (i + 1) % 4

        def patch(s, t):
            a, b = corner(i, t), corner(i1, t)
            return [a[k] + (b[k] - a[k]) * s for k in range(3)]

        stonework(part, patch, normal, 5.5 if i % 2 == 0 else 6.2, 4.33,
                  219 + i + 17 * side, GATE_GRANITE)


def main_roof(part, frame, base):
    # Rising ends and long barrel-tile courses of the irimoya (hip-and-gable) roof.
    spans = (0, .13, .28, .48, .72, .91, 1)
    ribs = 60

    def roof(u, r, side):
        half_span = 8.18 - 1.83 * r ** .88
        return (u * half_span, side * (3.49 - 3.49 * r),
                base + 7.08 + 3.28 * r ** 1.20 + .25 * (1 - r) ** 2 * abs(u) ** 5)

    for side in (-1, 1):
        for a, b in zip(spans, spans[1:]):
            for i in range(12):
                u, v = (i / 6 - 1), ((i + 1) / 6 - 1)
                tile(part, frame, [roof(u, a, side), roof(v, a, side),
                     roof(v, b, side), roof(u, b, side)], ROOF[(i + int(a * 12)) % len(ROOF)], (0, 0, 1))
        # Convex cross-section makes sunlight catch the ridges even without a texture.
        for index in range(ribs):
            middle = (index + .5) * 2 / ribs - 1
            for a, b in zip(spans, spans[1:]):
                for q, (w0, w1, y0, y1) in enumerate(((-.010, 0, .015, .067), (0, .010, .067, .015))):
                    corners = [(*p[:2], p[2] + yy) for p, yy in
                               ((roof(middle + w0, a, side), y0), (roof(middle + w1, a, side), y1),
                                (roof(middle + w1, b, side), y1), (roof(middle + w0, b, side), y0))]
                    tile(part, frame, corners, ROOF[(index * 11 + q) % len(ROOF)], (0, 0, 1))
        for i in range(12):
            a, b = roof(i / 6 - 1, 0, side), roof((i + 1) / 6 - 1, 0, side)
            beam(part, frame, a, b, .13, .17, "353D48")
            beam(part, frame, (*a[:2], a[2] - .155), (*b[:2], b[2] - .155), .17, .10, "E0DDD1")
        for i in range(ribs):
            p = roof((i + .5) * 2 / ribs - 1, 0, side)
            nose = [(p[0] + a, p[1] + .067 * side, p[2] + h)
                    for a, h in ((-.056, -.066), (.056, -.066), (.059, -.012),
                                 (.032, .042), (-.031, .048), (-.057, -.008))]
            tile(part, frame, nose, "58636D", frame.normal(0, side))

    for end in (-1, 1):
        # The gable inset closes the hip above the plaster end wall.
        tip = roof(end, 1, 1)
        for side in (-1, 1):
            ring = [roof(end, r, side) for r in spans]
            for i, (a, b) in enumerate(zip(ring, ring[1:])):
                h0 = min(a[2] - .25, base + 7.05 + .82 * spans[i])
                h1 = min(b[2] - .25, base + 7.05 + .82 * spans[i + 1])
                tile(part, frame, [a, b, (b[0] - .38 * end, b[1], h1),
                     (a[0] - .38 * end, a[1], h0)], "4C555F", frame.normal(end, 0))
                beam(part, frame, a, b, .125, .14, "414954")
            tile(part, frame, [roof(end, .10, side), tip,
                 (end * 6.22, 0, base + 6.94), (end * 6.22, side * 2.95, base + 6.94)],
                 "D9D6CB", frame.normal(end, 0))
        # The dark barrel crest and restrained fish-shaped end finials.
        for p, q, width in ((5.06, 6.32, .23), (6.32, 6.57, .18)):
            beam(part, frame, (end * p, 0, base + 10.39), (end * q, 0, base + 10.48),
                 width, .18, "3D4756")
        chain = [(6.15, 10.45), (6.33, 10.60), (6.55, 10.79), (6.62, 11.0)]
        for i, ((a, y), (b, h)) in enumerate(zip(chain, chain[1:])):
            beam(part, frame, (end * a, 0, base + y), (end * b, 0, base + h), .22 - i * .045,
                 .18 - i * .037, "515B67")
    for h, width, color in ((10.36, .40, "464D57"), (10.51, .25, "495461")):
        beam(part, frame, (-6.28, 0, base + h), (6.28, 0, base + h), width, .18, color)


def otemon(part, settings):
    frame = Frame.at(settings["center"], settings["axis"])
    base = settings["height"]
    for side in (-1, 1):
        gate_pier(part, frame, base, side)
    block(part, frame, -6.55, 6.55, -2.63, 2.63, base + 4.08, base + 7.12, "E1DED1")
    block(part, frame, -6.58, 6.58, -2.67, 2.67, base + 5.04, base + 5.13, "F3EEE0")
    block(part, frame, -6.73, 6.73, -2.74, 2.74, base + 6.86, base + 7.04, "CECBBE")
    for side in (-1, 1):
        v = 2.646 * side
        grille = [(u, v, base + h) for u, h in ((-3.18, 5.57), (3.18, 5.57), (3.18, 6.63), (-3.18, 6.63))]
        tile(part, frame, grille, "1F2327", frame.normal(0, side))
        for index in range(30):
            u = -3.10 + index * .214
            low, high = sorted((v + side * .018, v + side * .157))
            block(part, frame, u - .041, u + .041, low, high, base + 5.60, base + 6.60,
                  ("2A302F", "353734", "302D27")[index % 3])
        for h in (5.62, 6.56):
            beam(part, frame, (-3.26, v + .11 * side, base + h),
                 (3.26, v + .11 * side, base + h), .154, .15, "373733")

        # A short tiled awning and exposed oak framing surround the open passage.
        for i in range(34):
            a, b = -3.89 + i * .229, -3.89 + (i + 1) * .229
            v0, v1 = side * 2.62, side * 3.69
            tile(part, frame, [(a, v0, base + 4.34), (b, v0, base + 4.34),
                 (b, v1, base + 3.96), (a, v1, base + 3.96)], ROOF[i % len(ROOF)], (0, 0, 1))
            for h, offset in ((.037, -.027), (.008, .037)):
                tile(part, frame, [(a + .102, v0, base + 4.38), (a + .102 + offset, v0, base + 4.34 + h),
                     (a + .102 + offset, v1, base + 3.96 + h), (a + .102, v1, base + 4.0)], "525B67", (0, 0, 1))
            if i % 4 == 0:
                beam(part, frame, (a, side * 2.85, base + 4.18), (a, v1, base + 3.88),
                     .072, .099, "694A35")
        beam(part, frame, (-3.94, side * 3.65, base + 3.93), (3.94, side * 3.65, base + 3.93),
             .114, .158, "3E3831")
        for h, wood in ((3.40, "433020"), (3.61, "926144"), (3.79, "5C3C29")):
            beam(part, frame, (-3.73, side * 2.79, base + h), (3.73, side * 2.79, base + h),
                 .24, .164, wood)
    for u in (-2.37, 2.37):
        for v in (-2.86, 2.86):
            block(part, frame, u - .12, u + .12, v - .15, v + .15, base - .04, base + 3.59, "543D2C")
        side = 1 if u > 0 else -1
        for i in range(6):
            x = side * (1.74 + .112 * i)
            block(part, frame, x - .035, x + .035, -2.99, -2.91, base + .075, base + 3.27,
                  ("B79869", "CFB384", "A1845D")[i % 3])
        for h in (.13, 1.68, 3.28):
            a, b = sorted((side * 1.68, side * 2.40))
            block(part, frame, a, b, -3.04, -2.88, base + h, base + h + .091, "473A2B")
    block(part, frame, -2.59, 2.59, -2.63, 2.63, base + 3.36, base + 3.59, "593F2B")
    main_roof(part, frame, base)
    gate_forecourt(part, frame, base)


def gate_forecourt(part, frame, base):
    # The pale approach tiles are visible between the two flanking gardens.
    for i in range(7):
        for j in range(9):
            u, v = -2.39 + i * .68, -5.72 + j * .87
            corners = [(a, b, base + .069) for a, b in
                       ((u, v), (u + .663, v), (u + .663, v + .858), (u, v + .858))]
            tile(part, frame, corners, ("C4C8C3", "CFD1C9", "BCC2BC")[(i * 3 + j) % 3], (0, 0, 1))

    for side in (-1, 1):
        # Only the low attached wall sections visible beside the gate are modeled.
        lo, hi = sorted((side * 7.37, side * 11.95))
        block(part, frame, lo, hi, .31, .81, base - .15, base + .46, "A8ABA0")
        block(part, frame, lo, hi, .40, .72, base + .44, base + 1.62, "E4E1D4")
        for j in range(16):
            a, b = lo + 4.58 * j / 16, lo + 4.58 * (j + 1) / 16
            for end in (-1, 1):
                mid, edge = .56, .56 + end * .36
                tile(part, frame, [(a, mid, base + 1.85), (a, edge, base + 1.62),
                     (b, edge, base + 1.62), (b, mid, base + 1.85)], ROOF[j % len(ROOF)], (0, 0, 1))
        beam(part, frame, (lo, .555, base + 1.847), (hi, .555, base + 1.847), .126, .095, "535B65")
        for j in range(4):
            a, b = sorted((side * (5.35 + j * .93), side * (6.326 + j * .93)))
            hedge_color = ("586A43", "53633D", "607148", "4F613C")[j]
            block(part, frame, a, b, -4.94, -4.29, base - .19, base + .43 + (j % 2) * .04, hedge_color)

        # Asymmetric tiers on the small pruned pines contrast with the straight wall.
        u, v = side * (5.45 if side > 0 else 4.73), -4.06
        origin = (u, v, base - .15)
        tip = (u + side * .32, v - .12, base + 2.74)
        beam(part, frame, origin, tip, .126, .159, "6F6551")
        for j, (offset, out, lift, radius) in enumerate(((.90, -.27, 1.48, .64),
                                                        (-.64, .19, 1.99, .57), (.32, -.13, 2.69, .47))):
            center = (u + offset * side, v + out, base + lift)
            beam(part, frame, (u + side * .19, v - .09, base + lift - .37), center,
                 .075, .087, "635A48")
            ring = [(center[0] + radius * cos(k * pi / 3), center[1] + radius * .62 * sin(k * pi / 3), center[2])
                    for k in range(6)]
            for k, a in enumerate(ring):
                q = ring[(k + 1) % 6]
                tile(part, frame, [a, q, (center[0], center[1], center[2] + .38 * radius)],
                     ("476744", "557750", "59754A", "63804F")[(k + j) % 4], (0, 0, 1))
                tile(part, frame, [a, q, (center[0], center[1], center[2] - .28 * radius)],
                     "426042", (0, 0, -1))


def shinkyo(part, settings):
    south, north = settings["ends"]
    axis = (north[0] - south[0], north[1] - south[1])
    length = hypot(*axis)
    frame = Frame.at(south, axis)
    south_h, north_h = settings["landings"]
    half = settings["width"] * .5

    def floor(distance):
        f = max(0, min(1, distance / length))
        return south_h * (1 - f) + north_h * f + settings["rise"] * sin(pi * f)

    def segment(a, b, lo, hi, under, over, color):
        corners = ((a, lo), (b, lo), (b, hi), (a, hi))
        part.prism([frame.point(u, v, floor(u) + under) for u, v in corners],
                   [frame.point(u, v, floor(u) + over) for u, v in corners], color)

    bays = 36
    edges = [length * i / bays for i in range(bays + 1)]
    for a, b in zip(edges[::3], edges[3::3]):
        segment(a, b, -half, half, -.49, -.032, "B4B8B5")
        for side in (-1, 1):
            v0, v1 = sorted((side * half, side * (half - .105)))
            segment(a, b, v0, v1, -.026, .067, "C4C7C1")
    for i, (a, b) in enumerate(zip(edges, edges[1:])):
        for lane in range(5):
            v0 = -half + .055 + lane * (half * 2 - .11) / 5
            v1 = v0 + (half * 2 - .11) / 5
            corners = [(u, v, floor(u)) for u, v in ((a + .008, v0 + .008),
                       (b - .008, v0 + .008), (b - .008, v1 - .008), (a + .008, v1 - .008))]
            shade = ("D0D2CC", "DADBD4", "C5C8C3", "D4D3CA")[(i * 7 + lane * 3) % 4]
            tile(part, frame, corners, shade if lane in (0, 2, 4) else "B8BDB9", (0, 0, 1))
    for end, sign in ((0, -1), (length, 1)):
        a, b = sorted((end, end + sign * 1.42))
        segment(a, b, -half - .20, half + .20, -.26, -.012, "B9B9AD")
    for fraction in (.36, .78):
        u = fraction * length
        block(part, frame, u - .31, u + .31, -.37, .37, settings["pierBottom"], floor(u) - .412, "BCC0BC")
        block(part, frame, u - .42, u + .42, -.57, .57, floor(u) - .68, floor(u) - .42, "B0B7B5")

    for side in (-1, 1):
        v = side * (half - .126)
        rail = "CC2C2E"
        for a, b in zip(edges[::2], edges[2::2]):
            for lift, w, h in ((.215, .12, .104), (.59, .106, .113), (1.02, .142, .118)):
                beam(part, frame, (a, v, floor(a) + lift), (b, v, floor(b) + lift), w, h, rail)
        for i in range(39):
            t = i / 38 * (length - .6) + .30
            y = floor(t)
            if i % 6 == 0 or i == 38:
                slender_post(part, frame, t, v, y + .036, y + 1.10, .101, .092, "CA2B2F", 8)
                rings = [(1.09, .102), (1.15, .123), (1.21, .105), (1.28, .046)]
                for j in range(6):
                    p, q = j * pi / 3, (j + 1) * pi / 3
                    normal = frame.normal(cos((p + q) * .5), sin((p + q) * .5))
                    for (h0, r0), (h1, r1) in zip(rings, rings[1:]):
                        tile(part, frame, [(t + r0 * cos(p), v + r0 * sin(p), y + h0),
                             (t + r0 * cos(q), v + r0 * sin(q), y + h0),
                             (t + r1 * cos(q), v + r1 * sin(q), y + h1),
                             (t + r1 * cos(p), v + r1 * sin(p), y + h1)], "303637", normal)
                    h, r = rings[-1]
                    tile(part, frame, [(t + r * cos(p), v + r * sin(p), y + h),
                         (t + r * cos(q), v + r * sin(q), y + h), (t, v, y + 1.35)], "394040", normal)
                for level in (.58, 1.00):
                    block(part, frame, t - .114, t + .114, v - .064, v + .064,
                          y + level - .042, y + level + .035, "748078")
            else:
                block(part, frame, t - .043, t + .043, v - .051, v + .051,
                      y + .051, y + 1.016, ("D32B32", "C82D32", "D03134")[i % 3])


def moat_wall(part, settings):
    for index, (a, b) in enumerate(zip(settings["points"], settings["points"][1:])):
        x, z, bottom_a, top_a = a
        x1, z1, bottom_b, top_b = b
        frame = Frame.at(a, (x1 - x, z1 - z))
        width = hypot(x1 - x, z1 - z)
        front = settings["side"]
        normal = frame.normal(0, front)
        def patch(s, t):
            y0 = max(0, min(1, s))
            y = ((1 - y0) * bottom_a + y0 * bottom_b) * (1 - t) + ((1 - y0) * top_a + y0 * top_b) * t
            return frame.point(s * width, front * .57 * (1 - t), y)
        part.face([patch(0, 0), patch(1, 0), patch(1, 1), patch(0, 1)], "666E5E", normal)
        stonework(part, patch, normal, width, max(top_a - bottom_a, top_b - bottom_b),
                  403 + index, MOAT_GRANITE)
        block(part, frame, 0, width, -front * .01 - .21, -front * .01 + .21,
              min(top_a, top_b) - .25, min(top_a, top_b) + .026, "8E9282")


def inside(x, z, outline):
    hit = False
    for (a, b), (c, d) in zip(outline, [[*outline[-1]], *outline[:-1]]):
        if (b > z) != (d > z) and x < (c - a) * (z - b) / (d - b) + a:
            hit = not hit
    return hit


LILAC = ("A58AC6", "BA9BD6", "D6B9E7", "C2A4DC", "9577B8", "E2CDEE", "B498CC", "9D7DBB")
LEAVES = ("657E47", "536C3E", "719153", "92A963", "789558", "5F7D48")


def flowers(part, x, z, y, length, radius, phase, seed, small=False):
    # The overlapping blossoms spiral around each taper, leaving openings and
    # an irregular silhouette instead of a solid cone with straight sides.
    buds = 3 if small else 7
    for i in range(buds):
        t = i / (buds - 1)
        angle = phase + i * 2.40
        u, v = cos(angle), sin(angle)
        width = radius * (1 - .66 * t)
        y0 = y - length * (.07 + .86 * t)
        x0, z0 = x + u * width * .47, z + v * width * .47
        top = (x0 - u * width * .39, z0 - v * width * .39, y0 + .105 * length)
        left = (x0 - v * width, z0 + u * width, y0)
        right = (x0 + v * width, z0 - u * width, y0 - .021 * length)
        tip = (x0 + u * width * .75, z0 + v * width * .75, y0 - .19 * length / (1 + t))
        part.face([top, left, right], LILAC[(seed + i * 3) % len(LILAC)], (u, v, .04))
        part.face([left, tip, right], LILAC[(seed + i * 3 + 2) % len(LILAC)], (u, v, .04))


def wisteria(part, blooms, settings):
    outline = settings["outline"]
    x0, z0, h0 = settings["grade"]
    dx, dz = settings["gradeSlope"]
    west, east = min(p[0] for p in outline), max(p[0] for p in outline)
    north, south = min(p[1] for p in outline), max(p[1] for p in outline)
    rng = Random(472670)

    def ground(x, z):
        return h0 + (x - x0) * dx + (z - z0) * dz

    def height(x, z):
        return ground(x, z) + settings["clearance"]

    def rows(area, spacing, axis):
        lo, hi = area
        index = 0
        while lo + index * spacing <= hi:
            line = lo + index * spacing
            cross = (west, east) if axis else (north, south)
            intersections = []
            for a, b in zip(outline, [outline[-1], *outline[:-1]]):
                u, v = a[axis], b[axis]
                if min(u, v) <= line < max(u, v):
                    t = (line - u) / (v - u)
                    intersections.append(a[1 - axis] + (b[1 - axis] - a[1 - axis]) * t)
            intersections.sort()
            for first, last in zip(intersections[::2], intersections[1::2]):
                if (last - first > .30 and cross[0] <= first <= last <= cross[1]):
                    yield ((first, line), (last, line)) if axis else ((line, first), (line, last))
            index += 1

    for axis in (0, 1):
        area = (north + .14, south) if axis else (west + .17, east)
        for index, (a, b) in enumerate(rows(area, 1.42 if axis else 1.37, axis)):
            raise_ = .067 if axis else .01
            part.beam((*a, height(*a) + raise_), (*b, height(*b) + raise_), .049, .052,
                      ("969A87", "778273", "858B79", "ABA990")[index % 4])
    for x in range(round(west + 2.2), round(east), 5):
        for z in range(round(north + 2.1), round(south), 5):
            if not inside(x, z, outline):
                continue
            frame = Frame.at((x, z), (1, 0))
            y = ground(x, z)
            slender_post(part, frame, 0, 0, y - .16, height(x, z) + .12, .044, .044, "555C50", 5)
            block(part, frame, -.108, .108, -.108, .108, y - .035, y + .165, "8E8C7F")

    for index, (x, z) in enumerate(settings["vines"]):
        y0, top = ground(x, z), height(x, z)
        phase = rng.random() * 2 * pi
        steps = [(x, z, y0 - .18)]
        for i in range(1, 6):
            angle = phase + i * 1.24
            steps.append((x + cos(angle) * i * .13, z + sin(angle) * i * .13, y0 + (top - y0) * i / 5))
        for j, (a, b) in enumerate(zip(steps, steps[1:])):
            part.beam(a, b, .31 - j * .038, .41 - j * .052, ("5B5140", "685841", "645C43")[j % 3])
        for fork in (-1, 1):
            a = steps[-1]
            for j in range(1, 6):
                b = (a[0] + cos(phase + j * .4) * fork * 1.17,
                     a[1] + sin(phase + j * .48) * 1.17, top + .09 + sin(.7 * j) * .10)
                if not inside(*b[:2], outline):
                    break
                part.beam(a, b, .14 - .017 * j, .145 - .016 * j, "554D3F")
                a = b

    step = 1.56
    for i in range(int((east - west) / step) + 1):
        for j in range(int((south - north) / step) + 1):
            x = west + step * (i + rng.uniform(.12, .92))
            z = north + step * (j + rng.uniform(.12, .92))
            first_pipe = west + .17
            x = first_pipe + round((x - first_pipe) / 1.37) * 1.37 + rng.uniform(-.031, .031)
            if not inside(x, z, outline):
                continue
            y, phase = height(x, z), rng.random() * 2 * pi
            amount = sin(x * .41 + z * .22) * cos(z * .35 - x * .18)
            if amount < -.57 and rng.random() < .57:
                continue
            length = rng.uniform(.55, 1.17) + .11 * amount
            flowers(blooms, x, z, y + .029, length, rng.uniform(.082, .179), phase, i + j,
                    small=(i + 3 * j) % 5 == 0)
            # Scattered attached clusters break the sampled layout and the rigid
            # metal grid without filling the spaces between vines with a solid roof.
            if (i + j) % 6 == 0:
                x2, z2 = x + .035 * cos(phase), z + .34 * sin(phase)
                if inside(x2, z2, outline):
                    flowers(blooms, x2, z2, height(x2, z2) + .018, length * .68, .079, phase + 1.37, i * 2 + j,
                            small=True)
            if (i * 3 + j) % 3 == 0:
                for k in range(2):
                    angle = phase + k * 2 * pi / 3
                    u, v = cos(angle), sin(angle)
                    size = rng.uniform(.19, .51)
                    leaf = [(x, z, y + .13), (x + size * (u - .45 * v), z + size * (v + .45 * u), y + .20),
                            (x + 1.42 * size * u, z + 1.42 * size * v, y + .15),
                            (x + size * (u + .42 * v), z + size * (v - .42 * u), y + .15)]
                    part.face(leaf, LEAVES[(i + j + k) % len(LEAVES)], (0, 0, 1))
                    leaf = [(p[0], p[1], p[2] - .006) for p in leaf]
                    part.face(leaf, LEAVES[(i + j + k + 1) % len(LEAVES)], (0, 0, -1))


def create_model(layout):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    x0, h0, z0 = layout["anchor"]

    def transform(p):
        x, z, height = p
        return (x - x0, z0 - z, height - h0)

    gate = Part("Otemon gate — tiled roof, plaster and granite", transform)
    bridge = Part("Shinkyo bridge and Tatsukibori stone banks", transform)
    trellis = Part("Gomangoku wisteria — trellis and vines", transform)
    blooms = Part("Gomangoku wisteria — spring racemes", transform)
    otemon(gate, layout["gate"])
    shinkyo(bridge, layout["bridge"])
    for wall in layout.get("walls", []):
        moat_wall(bridge, wall)
    wisteria(trellis, blooms, layout["wisteria"])
    material = paint_material("Park masonry, wood and metal", .82, .025)
    petal_material = paint_material("Sunlit lilac, lavender and mauve", .91, .0)
    petal_material.use_backface_culling = False
    for part in (gate, bridge, trellis, blooms):
        obj = part.object(petal_material if part is blooms else material)
        if obj.data.validate(verbose=True):
            raise RuntimeError(f"Invalid authored: {part.name}")


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("--layout", type=Path, default=SCRIPT.with_name("okazaki-park-layout.json"))
    cli.add_argument("--blend", type=Path, default=ROOT / "art/okazaki-park.blend")
    cli.add_argument("--glb", type=Path, default=ROOT / "public/station/okazaki-park.glb")
    cli.add_argument("--metadata", type=Path, default=ROOT / "src/okazaki-park-asset.js")
    action = cli.add_mutually_exclusive_group(required=True)
    action.add_argument("--rebuild", action="store_true")
    action.add_argument("--export-edited", action="store_true")
    args = cli.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    if args.rebuild:
        create_model(json.loads(args.layout.read_text(encoding="utf-8")))
        bpy.context.preferences.filepaths.save_version = 0
        args.blend.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(args.blend.resolve()), compress=True)
    else:
        bpy.ops.wm.open_mainfile(filepath=str(args.blend.resolve()), load_ui=False, use_scripts=False)
    export_landmark_asset(args.glb, args.metadata, variable="okazakiParkAsset", builder="scripts/build-okazaki-park.py")


if __name__ == "__main__":
    main()
