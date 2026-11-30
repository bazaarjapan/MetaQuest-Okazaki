"""Model the river-facing buildings and public terraces at Higashi-Okazaki.

Footprint reference: OpenStreetMap contributors, ways 914133820–22 and
1558335243 (https://www.openstreetmap.org/copyright).
Architectural reference: https://www.starts.co.jp/tokai/case/development/02/
and RIA's OTO Riverside Terrace design story.
Coordinates are east x, south z, and elevation h in the city's metre frame.
"""

from dataclasses import dataclass
from math import ceil, cos, hypot, pi, sin


# Simplified surveyed perimeters retain the skew along the river frontage,
# the forecourt between the north and hotel buildings, and the angled south wing.
NORTH = (
    (1193.89, -2947.98), (1259.63, -2935.31), (1262.98, -2942.01),
    (1266.42, -2954.99), (1264.71, -2955.36), (1195.91, -2962.47),
)
HOTEL = (
    (1190.02, -2934.86), (1225.17, -2928.60),
    (1222.66, -2914.63), (1188.79, -2920.68),
)
PARKING = (
    (1227.53, -2940.68), (1225.92, -2931.83), (1228.43, -2931.37),
    (1222.54, -2898.92), (1255.29, -2893.03), (1262.46, -2932.57),
    (1233.26, -2937.82), (1233.59, -2939.59),
)
SOUTH = (
    (1181.67, -2924.66), (1168.71, -2894.51), (1172.39, -2884.12),
    (1182.25, -2879.95), (1183.42, -2885.65), (1189.42, -2898.78),
    (1196.74, -2915.33), (1189.64, -2918.38), (1187.71, -2913.72),
    (1185.56, -2914.42), (1188.08, -2919.97),
)
EAST_LINK = (
    (1047.09, -2891.28), (1054.59, -2888.05), (1062.92, -2885.26),
    (1073.15, -2883.59), (1083.11, -2883.64), (1093.01, -2885.59),
    (1104.54, -2890.70), (1111.34, -2895.34), (1117.91, -2901.01),
    (1122.28, -2905.84), (1128.25, -2913.05), (1133.03, -2919.22),
)
OTO_LINK = (
    (1157.72, -2929.35), (1159.62, -2929.08), (1167.49, -2926.74),
    (1175.12, -2927.80), (1181.86, -2931.04), (1189.38, -2931.26),
)
UPPER_WALK = (
    (1188.61, -2976.30, 16.51), (1204.10, -2974.01, 16.65),
    (1219.50, -2971.73, 16.62), (1234.96, -2969.46, 16.66),
    (1248.65, -2967.65, 16.70), (1262.34, -2965.81, 16.75),
    (1273.01, -2964.76, 16.77),
)
LOWER_WALK = (
    (1184.51, -2993.04, 16.20), (1201.00, -2989.98, 16.30),
    (1217.00, -2986.99, 16.33), (1233.23, -2983.98, 16.32),
    (1248.00, -2982.72, 16.39), (1262.83, -2981.49, 16.44),
)

WHITE = "E0DFDB"
GRANITE = "B6B3AB"
FRAME = "444D54"
CHARCOAL = "323A43"
ROOF = "3E4751"
TIMBER = "977557"
MARL = "BABDC0"
WALK = "B7B6AF"
GLASS = ("607481", "6C7F89", "7C9DAF", "86A2AF")
RAIL_GLASS = "91B6B9"
RAIL = "A4B1B2"


@dataclass(frozen=True)
class Edge:
    start: tuple
    end: tuple
    normal: tuple

    @property
    def length(self):
        return hypot(self.end[0] - self.start[0], self.end[1] - self.start[1])

    def point(self, along, height, offset=0):
        fraction = along / self.length
        return (
            self.start[0] + fraction * (self.end[0] - self.start[0]) + offset * self.normal[0],
            self.start[1] + fraction * (self.end[1] - self.start[1]) + offset * self.normal[1],
            height,
        )

    def panel(self, part, start, end, bottom, top, color, offset=0):
        part.face([
            self.point(start, bottom, offset), self.point(end, bottom, offset),
            self.point(end, top, offset), self.point(start, top, offset),
        ], color, (*self.normal, 0))

    def slab(self, part, start, end, near, far, bottom, top, color):
        corners = ((start, near), (end, near), (end, far), (start, far))
        part.prism(
            [self.point(along, bottom, offset) for along, offset in corners],
            [self.point(along, top, offset) for along, offset in corners],
            color,
        )


def contour(ring):
    sides = list(zip(ring, ring[1:] + ring[:1]))
    area = sum(a[0] * b[1] - a[1] * b[0] for a, b in sides)
    sign = 1 if area > 0 else -1
    for start, end in sides:
        dx, dz = end[0] - start[0], end[1] - start[1]
        length = hypot(dx, dz)
        yield Edge(start, end, (sign * dz / length, -sign * dx / length))


def flat_volume(part, ring, bottom, top, color, top_color=None):
    part.face([(*p, top) for p in ring], top_color or color, (0, 0, 1))
    part.face([(*p, bottom) for p in ring], color, (0, 0, -1))
    for edge in contour(ring):
        edge.panel(part, 0, edge.length, bottom, top, color)


def glass_wall(part, edge, bottom, top, offset=0, spacing=2.2):
    count = max(1, round(edge.length / spacing))
    step = edge.length / count
    edge.panel(part, 0, edge.length, bottom, top, FRAME, offset)
    for pi in range(count):
        low, high = pi * step + 0.08, (pi + 1) * step - 0.08
        lintel = top - (top - bottom) * 0.20
        edge.panel(part, low, high, bottom + 0.1, lintel - 0.035,
                   GLASS[(pi + 1) % len(GLASS)], offset + 0.012)
        edge.panel(part, low, high, lintel + 0.04, top - 0.09,
                   GLASS[(pi + 2) % len(GLASS)], offset + 0.012)


def balcony_guard(part, edge, start, end, height, offset):
    count = max(1, round((end - start) / 2.2))
    step = (end - start) / count
    for index in range(count):
        along = start + index * step
        edge.panel(part, along + 0.045, along + step - 0.045,
                   height + 0.08, height + 1.08, RAIL_GLASS, offset)
    for index in range(count + 1):
        along = start + index * step
        part.beam(edge.point(along, height, offset), edge.point(along, height + 1.14, offset),
                  0.045, 0.065, RAIL)
    part.beam(edge.point(start, height + 1.14, offset), edge.point(end, height + 1.14, offset),
              0.055, 0.065, RAIL)


def terrace(part, edge, start, end, height, width):
    edge.slab(part, start, end, 0, width, height - 0.66, height - 0.19, CHARCOAL)
    edge.slab(part, start, end, 0, width, height - 0.19, height, WHITE)
    balcony_guard(part, edge, start, end, height, width - 0.06)
    for along in (start, end):
        part.beam(edge.point(along, height + 1.14), edge.point(along, height + 1.14, width - 0.06),
                  0.055, 0.065, RAIL)


def roof_eaves(part, ring, height, stretch):
    center_x = sum(x for x, _ in ring) / len(ring)
    center_z = sum(z for _, z in ring) / len(ring)
    eaves = tuple((
        center_x + (x - center_x) * stretch[0],
        center_z + (z - center_z) * stretch[1],
    ) for x, z in ring)
    flat_volume(part, eaves, height - 0.34, height, CHARCOAL, ROOF)
    part.face([(*p, height - 0.345) for p in eaves], TIMBER, (0, 0, -1))
    return eaves


def shop_wing(part, ring, base, roof_height, deck_height, river_facing):
    # The south shops take the same palette, with solid panels on the street
    # side and the deep glazed balcony toward the courtyard.
    for edge in contour(ring):
        edge.panel(part, 0, edge.length, base - 0.85, roof_height - 0.15, WHITE)
        edge.panel(part, 0, edge.length, base - 0.85, base + 0.97, GRANITE, 0.02)
        public_side = edge.length > 7 and (
            edge.normal[1] < -0.20 if river_facing else edge.normal[0] > 0.25
        )
        if public_side:
            glass_wall(part, edge, base + 1.02, deck_height - 0.75, 0.018, spacing=2.35)
            glass_wall(part, edge, deck_height + 0.04, roof_height - 0.48, 0.018, spacing=2.35)
            terrace(part, edge, 0.04, edge.length - 0.04, deck_height, 2.6 if river_facing else 1.65)
            edge.panel(part, 0.01, edge.length - 0.01, base + 0.95, base + 1.06, GRANITE, 0.045)
        else:
            glass_wall(part, edge, base + 1.19, base + 3.15, 0.025, spacing=2.25)
            edge.panel(part, 0, edge.length, deck_height - 0.48, deck_height + 0.15, CHARCOAL, 0.025)
            if edge.length > 8:
                glass_wall(part, edge, deck_height + 0.95, roof_height - 0.9, 0.027, spacing=1.95)
    roof_eaves(part, ring, roof_height, (1.02, 1.11 if river_facing else 1.04))


def hotel(part, base, deck_height):
    # River-facing staggered blue windows and narrow vertical white metal panels.
    top = base + 31.3
    flat_volume(part, HOTEL, base - 0.85, top, WHITE)
    sides = list(contour(HOTEL))
    for edge in sides:
        glass_wall(part, edge, base + 0.33, base + 3.84, 0.026)
        glass_wall(part, edge, base + 4.34, deck_height - 0.20, 0.026)
        edge.panel(part, 0, edge.length, base + 3.84, base + 4.30, CHARCOAL, 0.027)
        edge.panel(part, 0, edge.length, deck_height - 0.37, deck_height + 0.12, CHARCOAL, 0.034)
        count = max(4, round(edge.length / 2.6))
        width = edge.length / count
        low = deck_height + 0.10
        spacing = (top - low) / 7
        for floor in range(7):
            bottom = low + floor * spacing
            if edge.length < 18:
                edge.panel(part, 0, edge.length, bottom, bottom + 0.09, MARL, 0.022)
            for bay in range(count):
                along = bay * width
                color = ("DADAD6", "E5E4DF", "D5D8D8")[(floor + bay * 2) % 3]
                edge.panel(part, along + 0.015, along + width - 0.019, bottom + 0.018,
                           bottom + spacing - 0.021, color, 0.013)
                left = along + width * ((0.15, 0.39, 0.59)[(bay + floor) % 3])
                right = left + width * (0.27 if (bay + floor * 2) % 4 else 0.39)
                edge.panel(part, left - 0.038, right + 0.04, bottom + 0.16,
                           bottom + spacing - 0.25, FRAME, 0.026)
                edge.panel(part, left, right, bottom + 0.23, bottom + spacing - 0.31,
                           GLASS[(bay + floor) % len(GLASS)], 0.04)
    river_edge = sides[0]
    terrace(part, river_edge, 0, river_edge.length * 0.32, top - 3.12, 1.75)
    river_edge.slab(part, 0.1, river_edge.length * 0.32, -8.2, -0.11, top - 0.18, top + 2.02, WHITE)
    river_edge.slab(part, -0.35, river_edge.length * 0.32 + 0.68, -8.87, 0.8,
                    top + 2.02, top + 2.30, CHARCOAL)


def garage(part, base):
    top = base + 19.89
    flat_volume(part, PARKING, base - 0.75, top, MARL, ROOF)
    for edge in contour(PARKING):
        if edge.length < 6:
            continue
        count = max(1, round(edge.length / 4.0))
        step = edge.length / count
        for floor in range(5):
            height = base + 0.49 + floor * 3.72
            edge.panel(part, 0.045, edge.length - 0.045, height, height + 2.52, CHARCOAL, 0.025)
            edge.panel(part, 0.035, edge.length - 0.032, height + 0.42, height + 1.18, "626B70", 0.033)
            for bay in range(count + 1):
                along = bay * step
                edge.slab(part, max(0, along - 0.12), min(edge.length, along + 0.12),
                          0, 0.16, height - 0.10, height + 2.66, "A6A8A8")
        edge.panel(part, 0, edge.length, top - 0.48, top - 0.02, CHARCOAL, 0.025)


def path_edges(points, width):
    def unit(a, b):
        length = hypot(b[0] - a[0], b[1] - a[1])
        return (b[0] - a[0]) / length, (b[1] - a[1]) / length

    normals = [(-dz, dx) for dx, dz in (unit(a, b) for a, b in zip(points, points[1:]))]
    offsets = [normals[0]]
    for a, b in zip(normals, normals[1:]):
        scale = max(0.75, 1 + a[0] * b[0] + a[1] * b[1])
        offsets.append(((a[0] + b[0]) / scale, (a[1] + b[1]) / scale))
    offsets.append(normals[-1])
    return [(
        (x + nx * width / 2, z + nz * width / 2, h),
        (x - nx * width / 2, z - nz * width / 2, h),
    ) for (x, z, h), (nx, nz) in zip(points, offsets)]


def path_surface(part, points, width, depth, color):
    edges = path_edges(points, width)
    for (a, b), (c, d) in zip(edges, edges[1:]):
        face = [a, b, d, c]
        part.prism([(x, z, h - depth) for x, z, h in face], face, color)
    return edges


def blend_point(a, b, fraction):
    return tuple(start + (end - start) * fraction for start, end in zip(a, b))


def lift(point, height):
    x, z, h = point
    return (x, z, h + height)


def sloping_walk(points, start_height, end_height):
    runs = [0]
    for a, b in zip(points, points[1:]):
        runs.append(runs[-1] + hypot(b[0] - a[0], b[1] - a[1]))
    return [(*point, start_height + (end_height - start_height) * run / runs[-1])
            for point, run in zip(points, runs)]


def sloped_guard(part, a, b, normal):
    count = max(1, ceil(hypot(b[0] - a[0], b[1] - a[1]) / 2.1))
    for index in range(count):
        p = blend_point(a, b, (index + 0.027) / count)
        q = blend_point(a, b, (index + 0.973) / count)
        glass_face = [lift(p, 0.085), lift(q, 0.085), lift(q, 1.025), lift(p, 1.025)]
        part.face(glass_face, RAIL_GLASS, normal)
        part.face([(x - normal[0] * 0.015, z - normal[1] * 0.015, h)
                   for x, z, h in glass_face], RAIL_GLASS, (-normal[0], -normal[1], 0))
        post = blend_point(a, b, index / count)
        part.beam(post, lift(post, 1.13), 0.055, 0.08, FRAME)
    part.beam(lift(a, 1.11), lift(b, 1.11), 0.055, 0.07, RAIL)


def raised_walk(part, points, width, canopy=False, omit_guards=()):
    edges = path_surface(part, points, width, 0.27, WALK)
    for index, ((a, b), (c, d)) in enumerate(zip(edges, edges[1:])):
        for p, q, sign in ((a, c, 1), (b, d, -1)):
            dx, dz = q[0] - p[0], q[1] - p[1]
            length = hypot(dx, dz)
            normal = (-sign * dz / length, sign * dx / length, 0)
            part.face([lift(p, -0.74), lift(q, -0.74), lift(q, -0.24), lift(p, -0.24)],
                      CHARCOAL, normal)
            if index not in omit_guards and (index, sign) not in omit_guards:
                sloped_guard(part, p, q, normal)
        for amount in (0.24, 0.76):
            part.beam(lift(blend_point(a, b, amount), -0.45),
                      lift(blend_point(c, d, amount), -0.45), 0.19, 0.45, FRAME)
    if canopy:
        roof_edges = path_surface(part, [lift(point, 3.24) for point in points], width - 0.55,
                                  0.17, MARL)
        for a, b in roof_edges[1:]:
            part.beam(a, b, 0.12, 0.22, FRAME)
            for x, z, h in (a, b):
                part.beam((x, z, h - 3.24), (x, z, h - 0.055), 0.11, 0.15, FRAME)
    return edges


def pier(part, x, z, base, top, radius=0.53):
    contour_points = [(x + radius * cos(angle * pi / 5), z + radius * sin(angle * pi / 5))
                      for angle in range(10)]
    part.prism([(*point, base - 0.24) for point in contour_points],
               [(*point, top - 0.47) for point in contour_points], "626B70")
    part.box(x - 0.83, x + 0.83, z - 0.69, z + 0.69, top - 0.54, top - 0.42, FRAME)


def staircase(part, low, high, width):
    run = hypot(high[0] - low[0], high[1] - low[1])
    count = ceil((high[2] - low[2]) / 0.17)
    dx, dz = (high[0] - low[0]) / run, (high[1] - low[1]) / run
    across = (-dz, dx)

    def point(fraction, offset, height):
        p = blend_point(low, high, fraction)
        return p[0] + offset * across[0], p[1] + offset * across[1], height

    slab = [point(0, -width / 2, low[2]), point(0, width / 2, low[2]),
            point(1, width / 2, high[2]), point(1, -width / 2, high[2])]
    part.prism([lift(p, -0.41) for p in slab], [lift(p, -0.19) for p in slab], GRANITE)
    for index in range(count):
        start, end = index / count, (index + 1) / count
        top = blend_point(low, high, end)[2]
        old = blend_point(low, high, start)[2]
        a, b = (point(start, offset, top) for offset in (-width / 2, width / 2))
        c, d = (point(end, offset, top) for offset in (-width / 2, width / 2))
        part.face([a, b, d, c], GRANITE if index % 4 else WALK, (0, 0, 1))
        part.face([lift(a, old - top), lift(b, old - top), b, a], "8F8F88", (-dx, -dz, 0))
    for offset in (-width / 2, width / 2):
        p, q = point(0, offset, low[2]), point(1, offset, high[2])
        part.beam(lift(p, -0.19), lift(q, -0.19), 0.16, 0.40, FRAME)
        part.beam(lift(p, 1.0), lift(q, 1.0), 0.06, 0.08, RAIL)
        for i in range(0, count + 1, 5):
            at = blend_point(p, q, i / count)
            part.beam(at, lift(at, 1.0), 0.064, 0.064, FRAME)


def sphere_mesh(part, center, size, colors):
    x, z, height = center
    sx, sz, sy = size
    rings = [[(
        x + sx * cos(longitude * pi / 4) * cos(latitude),
        z + sz * sin(longitude * pi / 4) * cos(latitude),
        height + sy * sin(latitude),
    ) for longitude in range(8)] for latitude in (-pi / 3, -pi / 6, 0, pi / 6, pi / 3)]
    for row, (a, b) in enumerate(zip(rings, rings[1:])):
        for index in range(len(a)):
            end = (index + 1) % len(a)
            normal = (cos((index + 0.5) * pi / 4), sin((index + 0.5) * pi / 4), 0)
            part.face([a[index], a[end], b[end], b[index]], colors[(row + index) % len(colors)], normal)
    for apex, ring, outward in (
        ((x, z, height - sy), rings[0], (0, 0, -1)),
        ((x, z, height + sy), rings[-1], (0, 0, 1)),
    ):
        for index in range(len(ring)):
            part.face([apex, ring[index], ring[(index + 1) % len(ring)]], colors[index % len(colors)], outward)


def plaza_statue(part, height):
    # Original simplified silhouette used to identify the surveyed landmark.
    x, z = 1144.80, -2928.40
    part.box(x - 3.8, x + 3.8, z - 2.45, z + 2.45, height, height + 0.30, GRANITE)
    part.box(x - 2.85, x + 2.85, z - 1.79, z + 1.79,
             height + 0.28, height + 4.15, "8E8B7F")
    part.box(x - 2.97, x + 2.97, z - 1.89, z + 1.89,
             height + 4.12, height + 4.35, "A09A8C")
    bronze = ("626554", "555D51", "4C5048")
    bronze_shadow = "4C5150"
    sphere_mesh(part, (x, z, height + 6.47), (1.85, 0.65, 0.75), bronze)
    sphere_mesh(part, (x + 1.48, z, height + 7.06), (0.57, 0.47, 1.21), bronze)
    sphere_mesh(part, (x + 2.13, z, height + 7.61), (0.74, 0.38, 0.37), bronze)
    for (dx, dz, bottom), (knee_x, knee_z, knee_h), root_x in (
        ((1.83, 0.36, 4.36), (1.46, 0.43, 5.28), 1.03),
        ((2.26, -0.33, 5.05), (1.73, -0.43, 5.45), 1.04),
        ((-1.64, 0.30, 4.35), (-1.55, 0.41, 5.13), -1.22),
        ((-1.39, -0.34, 4.35), (-1.60, -0.40, 5.50), -1.24),
    ):
        knee = (x + knee_x, z + knee_z, height + knee_h)
        part.beam((x + root_x, z + dz, height + 6.32), knee, 0.35, 0.35, bronze[1])
        part.beam(knee, (x + dx, z + dz, height + bottom), 0.23, 0.23, bronze_shadow)
    part.beam((x - 1.53, z, height + 6.81), (x - 2.51, z + 0.19, height + 5.56),
              0.19, 0.25, bronze_shadow)
    sphere_mesh(part, (x - 0.16, z, height + 7.92), (0.49, 0.49, 0.79), bronze)
    sphere_mesh(part, (x - 0.03, z, height + 8.94), (0.31, 0.30, 0.36), bronze)
    part.beam((x - 0.04, z, height + 8.97), (x + 0.18, z, height + 9.50), 0.15, 0.16, bronze[0])
    for side in (-1, 1):
        part.beam((x - 0.15, z + side * 0.40, height + 8.30),
                  (x + 0.89, z + side * 0.34, height + 7.74), 0.25, 0.28, bronze[1])
        part.beam((x - 0.25, z + side * 0.50, height + 7.66),
                  (x + 0.25, z + side * 0.68, height + 6.16), 0.31, 0.32, bronze_shadow)


def public_plaza(part, height):
    ring = tuple((1141.90 + 18.4 * cos(index * pi / 12), -2926.60 + 13.4 * sin(index * pi / 12))
                 for index in range(24))
    flat_volume(part, ring, height - 0.80, height, CHARCOAL, WALK)
    for edge in contour(ring):
        mid = edge.point(edge.length * 0.5, height)
        if (mid[0] < 1136 and mid[1] > -2921) or mid[0] > 1156:
            continue
        a, b = edge.point(0, height, -0.14), edge.point(edge.length, height, -0.14)
        sloped_guard(part, a, b, (*edge.normal, 0))
    for x, z, base in ((1139.70, -2936.20, 17.38), (1152.40, -2920.80, 17.50)):
        pier(part, x, z, base, height, radius=0.56)
    plaza_statue(part, height)


def riverbank(part):
    for path, width in ((UPPER_WALK, 2.8), (LOWER_WALK, 2.45)):
        tops = [lift(point, 0.10) for point in path]
        path_surface(part, tops, width, 0.21, WALK)
    for index in (1, 2, 4, 5):
        x, z, ground = UPPER_WALK[index]
        z += 2.9
        part.beam((x, z, ground - 0.07), (x, z, ground + 3.4), 0.27, 0.27, "766153")
        sphere_mesh(part, (x, z, ground + 4.26), (2.35, 1.85, 1.82),
                    ("668052", "82935E", "758B57"))
        for dx, dz in ((-1.55, 0.49), (1.26, 0.58), (0.38, -1.16)):
            sphere_mesh(part, (x + dx, z + dz, ground + 3.98), (1.52, 1.42, 1.47),
                        ("728B59", "819561", "668258"))
    for x, z, base in UPPER_WALK[1:-1]:
        part.box(x - 0.13, x + 0.13, z - 1.33, z - 1.12, base, base + 0.75, FRAME)
        part.box(x - 0.13, x + 0.13, z - 1.33, z - 1.12, base + 0.68, base + 0.78,
                 "E7D7A8")


def public_forecourt(part, base):
    ring = ((1198.28, -2946.72), (1220.04, -2942.52), (1221.49, -2930.62), (1198.04, -2934.65))
    flat_volume(part, ring, base - 0.31, base + 0.08, GRANITE, TIMBER)
    edge = next(contour(ring))
    for index in range(1, 10):
        along = index * edge.length / 10
        a = edge.point(along, base + 0.082, 0)
        # Narrow dark seams suggest the timber event terrace without a tiled mesh.
        b = (a[0] - 0.20, a[1] + 10.8, a[2])
        part.beam(a, b, 0.035, 0.012, "806B55")


def build_river(part, landmarks):
    """Append the OTO blocks, plaza and surveyed walks to a world-space Part."""
    oto = landmarks["oto"]
    east_gate = oto["deckHeight"]
    plaza_height = east_gate - 1.55
    deck = east_gate - 2.10
    shop_wing(part, NORTH, oto["northBase"], oto["northBase"] + 14.75, deck, river_facing=True)
    shop_wing(part, SOUTH, oto["southBase"], oto["southBase"] + 12.20, deck, river_facing=False)
    hotel(part, oto["hotelBase"], deck)
    garage(part, oto["parkingBase"])
    public_forecourt(part, oto["plazaBase"])

    # Site heights are GSI DEM samples. The deck section connecting to the
    # existing east gate and both OTO terraces follows a shallow slope.
    main_walk = sloping_walk(EAST_LINK, east_gate, plaza_height - 0.016)
    edges = raised_walk(part, main_walk, 4.8, canopy=True, omit_guards=(10, (9, 1)))
    for index, ground in ((2, 18.76), (4, 18.64), (9, 18.04)):
        x, z, top = main_walk[index]
        pier(part, x, z, ground, top)
    public_plaza(part, plaza_height)
    staircase(part, (1147.60, -2899.05, 17.94), lift(blend_point(edges[9][0], edges[10][0], 0.20), 0.025), 3.42)
    connector = sloping_walk(OTO_LINK, plaza_height - 0.019, deck)
    raised_walk(part, connector, 3.65, canopy=True, omit_guards=(0, 4))
    riverbank(part)
