"""Generate Sakurano-shiro Bridge and the approach to Rokusho Shrine.

Local coordinates are world east x, south z and elevation h, in metres.
Bridge dimensions and structure: https://www.city.okazaki.lg.jp/shisei/machi/1002990/1012419/1003030.html
Bridge wood, railing and pavilion details: https://www.tetor.co.jp/blank-10
and https://www.open-a.co.jp/works/8414/
Shrine sequence: https://okazaki-kanko.jp/feature/okamairi-12sha36zizo/12sha-rokusho
Footways and torii positions: https://www.openstreetmap.org/copyright
Ground elevations: GSI DEM in the application's PLATEAU coordinate frame.
"""

from dataclasses import dataclass
from math import cos, hypot, pi, sin

from mathutils import Vector


@dataclass(frozen=True)
class Frame:
    x: float
    z: float
    dx: float
    dz: float

    @classmethod
    def along(cls, a, b):
        dx, dz = b[0] - a[0], b[1] - a[1]
        length = hypot(dx, dz)
        return cls(a[0], a[1], dx / length, dz / length)

    def point(self, distance, lateral, height):
        return (self.x + self.dx * distance - self.dz * lateral,
                self.z + self.dz * distance + self.dx * lateral, height)


def flat_box(part, frame, start, end, left, right, bottom, top, color):
    corners = ((start, left), (end, left), (end, right), (start, right))
    part.prism([frame.point(*corner, bottom) for corner in corners],
               [frame.point(*corner, top) for corner in corners], color)


def beam(part, frame, a, b, width, depth, color):
    part.beam(frame.point(*a), frame.point(*b), width, depth, color)


def side_face(part, frame, a, b, side, axis, color):
    normal = (-frame.dz * side, frame.dx * side, 0)
    part.face([frame.point(*p) for p in (
        (a[0], axis, a[1]), (b[0], axis, b[1]), (b[0], axis, b[2]), (a[0], axis, a[2]),
    )], color, normal)


def tapered_post(part, start, end, radius0, radius1, color, sides=8):
    a, b = Vector(start), Vector(end)
    axis = (b - a).normalized()
    seed = Vector((0, 0, 1)) if abs(axis.z) < .9 else Vector((1, 0, 0))
    u = axis.cross(seed).normalized()
    v = axis.cross(u).normalized()
    ring = [u * cos(i * 2 * pi / sides) + v * sin(i * 2 * pi / sides) for i in range(sides)]
    part.prism([a + radius0 * r for r in ring], [b + radius1 * r for r in ring], color)


BRIDGE_LENGTH = 121.5
BRIDGE_FRAME = Frame.along((880.62, -3142.20), (913.15, -3259.10))
BRIDGE_PROFILE = (
    (-9.2, 16.17), (0.0, 16.99), (26.75, 17.86), (60.75, 18.37),
    (94.75, 18.12), (121.5, 17.58), (130.7, 17.30),
)
WOOD = ("BAAE9E", "C8B6A0", "B9A992", "C1B09A", "B1A79A", "CCB9A1")
FASCIA = ("A9977F", "B4A58F", "AE9D85", "BBB09E", "A69A89")
PICKETS = ("CDB69B", "C3AC90", "D0BA9E", "B7A189")
METAL = "4C5154"
GRANITE = "989891"
STONE = "B3B0A7"


def bridge_height(distance):
    for (a, h0), (b, h1) in zip(BRIDGE_PROFILE, BRIDGE_PROFILE[1:]):
        if distance <= b:
            return h0 + (h1 - h0) * (distance - a) / (b - a)
    return BRIDGE_PROFILE[-1][1]


def bridge_segment(part, a, b, left, right, low, high, color):
    corners = ((a, left), (b, left), (b, right), (a, right))
    part.prism([BRIDGE_FRAME.point(t, off, bridge_height(t) + low) for t, off in corners],
               [BRIDGE_FRAME.point(t, off, bridge_height(t) + high) for t, off in corners],
               color)


def sakurano_shiro_pavilion(part):
    # OpenA's built north-side shelter has a covered centre and end bays
    # outlined by exposed white steel frames.
    start, end = 74.4, 115.1
    left, right = -.90, 3.92
    bays = 9
    offset = (right - left) / 2

    def column_height(distance):
        return bridge_height(distance) + 3.11

    for i in range(bays + 1):
        distance = start + i * (end - start) / bays
        floor = bridge_height(distance)
        top = column_height(distance)
        for lateral in (left, right):
            flat_box(part, BRIDGE_FRAME, distance - .084, distance + .084,
                     lateral - .084, lateral + .084, floor + .008, top, "D1D2CB")
        for a, b in ((left, left + offset), (right, left + offset)):
            beam(part, BRIDGE_FRAME, (distance, a, top), (distance, b, top - .17),
                 .11, .15, "D6D7CE")
        if i < bays:
            next_post = start + (i + 1) * (end - start) / bays
            for lateral in (left, right):
                beam(part, BRIDGE_FRAME, (distance, lateral, top),
                     (next_post, lateral, column_height(next_post)), .12, .15, "D6D7CE")
    covered = [83.44, 89.0, 94.75, 101.0, 106.06]
    for a, b in zip(covered, covered[1:]):
        for u, v in ((left, left + offset), (right, left + offset)):
            heights = (3.23, 3.05)
            corners = ((a, u, heights[0]), (b, u, heights[0]),
                       (b, v, heights[1]), (a, v, heights[1]))
            part.prism([BRIDGE_FRAME.point(d, side, bridge_height(d) + h - .20)
                        for d, side, h in corners],
                       [BRIDGE_FRAME.point(d, side, bridge_height(d) + h)
                        for d, side, h in corners], "CACAC2")
            part.face([BRIDGE_FRAME.point(d, side, bridge_height(d) + h - .206)
                       for d, side, h in corners], "BA9472", (0, 0, -1))
    for distance, lateral in ((79.12, 1.49), (87.66, 2.07), (94.42, 2.06),
                              (102.40, 1.88), (110.55, 1.52)):
        floor = bridge_height(distance)
        flat_box(part, BRIDGE_FRAME, distance - 1.28, distance + 1.28,
                 lateral - .48, lateral + .45, floor + .03, floor + .37, "A98563")
        flat_box(part, BRIDGE_FRAME, distance - 1.37, distance + 1.35,
                 lateral - .48, lateral + .47, floor + .36, floor + .45, "C6A788")


def sakurano_shiro_bridge(part):
    # The OSM line includes the bridge approaches. The deck and four spans
    # use the published 121.5m structure, with short ramps at the joins.
    cuts = [d for d, _ in BRIDGE_PROFILE if 0 <= d <= BRIDGE_LENGTH]
    for a, b in zip(cuts, cuts[1:]):
        bridge_segment(part, a, b, -8.98, 8.98, -1.18, -.16, "72726B")
        bridge_segment(part, a, b, -9.50, 9.50, -.36, -.014, "8A8074")
        for side in (-1, 1):
            left, right = sorted((side * 8.90, side * 9.50))
            bridge_segment(part, a, b, left, right, -.94, -.18, "A39483")
    for a, b in ((-9.2, 0.0), (121.5, 130.7)):
        bridge_segment(part, a, b, -8.58, 8.58, -.44, .011, "B7B1A7")

    # Individual board bands and staggered end joints read as hinoki in both
    # long views and close-ups. Blade-width grooves reveal the backing safely.
    for row in range(74):
        left = -9.46 + row * .255
        right = left + .246
        joints = [(row % 4) * 3.65 + 12.78 * j for j in range(1, 10)]
        partitions = sorted(set(cuts + [j for j in joints if 0 < j < BRIDGE_LENGTH]))
        for index, (a, b) in enumerate(zip(partitions, partitions[1:])):
            start, end = a + .008, b - .008
            if end <= start:
                continue
            part.face([BRIDGE_FRAME.point(d, lateral, bridge_height(d) + .018)
                       for d, lateral in ((start, left), (end, left), (end, right), (start, right))],
                      WOOD[(row * 17 + index * 7) % len(WOOD)], (0, 0, 1))

    for side in (-1, 1):
        lateral = side * 8.10
        for a, b in zip(cuts, cuts[1:]):
            for lift, width, depth, color in ((.28, .065, .070, METAL), (1.16, .14, .10, "B8AA98"),
                                               (.102, .037, .035, "E2C58C")):
                beam(part, BRIDGE_FRAME, (a, lateral, bridge_height(a) + lift),
                     (b, lateral, bridge_height(b) + lift), width, depth, color)
        for i in range(25):
            distance = .34 + i * 5.024
            floor = bridge_height(distance)
            flat_box(part, BRIDGE_FRAME, distance - .044, distance + .044,
                     lateral - .067, lateral + .067, floor + .033, floor + 1.12, METAL)
        for i in range(295):
            distance = .32 + i * .409
            h = bridge_height(distance)
            a = (distance - .040, h + .11, h + 1.12)
            b = (distance + .040, h + .11, h + 1.12)
            for face in (-1, 1):
                side_face(part, BRIDGE_FRAME, a, b, face,
                          lateral + face * .022, PICKETS[(i + side) % len(PICKETS)])
        for i in range(87):
            a, b = i * 1.396, min(BRIDGE_LENGTH, (i + 1) * 1.396 - .015)
            h0, h1 = bridge_height(a), bridge_height(b)
            side_face(part, BRIDGE_FRAME, (a, h0 - .94, h0 - .10),
                      (b, h1 - .94, h1 - .10), side, side * 9.503, FASCIA[(i * 7) % len(FASCIA)])

    # Shallow concrete abutments and three rectangular river piers, rounded
    # upstream/downstream, carry the deck rather than the bank surface.
    for distance in (0, BRIDGE_LENGTH):
        top = bridge_height(distance) - .33
        flat_box(part, BRIDGE_FRAME, distance - 1.08, distance + 1.08,
                 -8.75, 8.75, top - 2.7, top, "96968D")
    for distance in (26.75, 60.75, 94.75):
        ring = ((-1.70, -5.82), (-1.18, -6.85), (1.18, -6.85), (1.70, -5.82),
                (1.70, 5.82), (1.18, 6.85), (-1.18, 6.85), (-1.70, 5.82))
        crown = bridge_height(distance) - 1.09
        part.prism([BRIDGE_FRAME.point(distance + a, v, 13.10) for a, v in ring],
                   [BRIDGE_FRAME.point(distance + .92 * a, .98 * v, crown) for a, v in ring],
                   "949590")
    sakurano_shiro_pavilion(part)


NORTH_APPROACH = (
    (1136.00, -2876.14, 18.38), (1132.95, -2856.29, 18.72),
    (1130.53, -2839.36, 18.96),
)
TRACK_CROSSING = (
    (1130.53, -2839.36, 18.96), (1128.65, -2832.66, 19.11),
    (1127.78, -2828.96, 19.20), (1127.22, -2826.97, 19.25),
    (1125.89, -2820, 19.41),
)
SOUTH_APPROACH = (
    (1125.89, -2820.00, 19.41), (1123.99, -2810.43, 19.62),
    (1122.02, -2800.33, 19.957), (1119.31, -2786.43, 20.834),
    (1112.04, -2759.31, 22.473), (1104.40, -2729.72, 24.168),
    (1097.10, -2702.57, 25.667), (1095.59, -2694.76, 26.064),
    (1090.92, -2675.69, 27.047), (1086.86, -2659.05, 27.900),
    (1081.50, -2636.44, 28.931), (1079.38, -2627.51, 29.400),
)
VERMILION = "AC4940"
V_CAP = "618382"
GATE_DARK = "3F4442"


def approach_ribbon(part, path, half, lift, color, *, edge_depth=0):
    # A shared normal at each corner keeps the joined strips watertight.
    banks = []
    for i, (x, z, h) in enumerate(path):
        axis = Frame.along(path[max(0, i - 1)], path[min(len(path) - 1, i + 1)])
        section = Frame(x, z, axis.dx, axis.dz)
        banks.append([section.point(0, side * half, h + lift) for side in (-1, 1)])
    for (a, b), (c, d) in zip(banks, banks[1:]):
        part.face([a, c, d, b], color, (0, 0, 1))
        if edge_depth:
            # Close the pavers down to the low side of the measured crossfall.
            for first, second in ((a, c), (d, b)):
                low_first = (*first[:2], first[2] - edge_depth)
                low_second = (*second[:2], second[2] - edge_depth)
                edge = Frame.along(first, second)
                part.face([first, second, low_second, low_first], "827F72", (edge.dz, -edge.dx, 0))


def gateway_cap(part, frame, base, half, height, stone):
    width = .60 if stone else .75
    silhouette = ((-1, .30), (-.87, .17), (-.63, .067), (-.36, .012), (0, 0),
                  (.36, .012), (.63, .067), (.87, .17), (1, .30))
    if stone:
        silhouette = silhouette[::2]
        rails = ((height - .29, .30, width, GRANITE),
                 (height + .01, .24, width + .17, "A5A59B"))
    else:
        rails = ((height - .29, .27, width, VERMILION),
                 (height - .03, .18, width + .13, GATE_DARK),
                 (height + .15, .10, width + .23, V_CAP))
    for (v, h), (next_v, next_h) in zip(silhouette, silhouette[1:]):
        for h0, thickness, projection, color in rails:
            def edge(lateral, offset):
                z = base + h0 + offset
                return [frame.point(depth, lateral * half, y) for depth, y in (
                    (-projection / 2, z), (projection / 2, z),
                    (projection / 2, z + thickness), (-projection / 2, z + thickness),
                )]
            part.prism(edge(v, h), edge(next_v, next_h), color)


def torii(part, frame, base, *, stone=False):
    half, height = (2.64, 4.69) if stone else (3.56, 5.24)
    spacing = 1.63 if stone else 2.02
    pole = GRANITE if stone else VERMILION
    for side in (-1, 1):
        v = side * spacing
        tapered_post(part, frame.point(0, v, base - .06),
                     frame.point(0, .952 * v, base + height - .25), .24, .20, pole, 10)
        tapered_post(part, frame.point(0, v, base - .08),
                     frame.point(0, v, base + .24), .31, .292, STONE if stone else GATE_DARK, 10)
        if not stone:
            for d in (-1.08, 1.08):
                tapered_post(part, frame.point(d, v, base - .09),
                             frame.point(d, v, base + 2.74), .217, .194, pole)
                flat_box(part, frame, d - .282, d + .282, v - .295, v + .295,
                         base + 2.69, base + 2.77, GATE_DARK)
            flat_box(part, frame, -1.11, 1.11, v - .145, v + .145,
                     base + 2.39, base + 2.62, pole)
    flat_box(part, frame, -.17, .17, -half + .29, half - .29,
             base + height - 1.31, base + height - 1.03, GRANITE if stone else VERMILION)
    gateway_cap(part, frame, base, half, height, stone)
    if stone:
        return
    for side in (-1, 1):
        a, b = sorted((side * .264, side * .302))
        flat_box(part, frame, a, b, -.31, .31, base + height - 1.08, base + height - .198, "8A6C45")
        flat_box(part, frame, side * .306 - .006, side * .306 + .006,
                 -.256, .256, base + height - 1.02, base + height - .237, "333132")
    for i in range(8):
        v, end = -spacing + i * spacing / 4, -spacing + (i + 1) * spacing / 4

        def sag(lateral):
            return base + height - 1.14 - .44 * (1 - (lateral / spacing) ** 2)

        beam(part, frame, (-.19, v, sag(v)), (-.19, end, sag(end)), .053, .054, "AA926B")
        if i % 2:
            flat_box(part, frame, -.235, -.199, v - .047, v + .039,
                     sag(v) - .325, sag(v) - .016, "CDC9AF")


def stone_lantern(part, frame, lateral, height):
    for width, lo, hi, color in ((.81, -.07, .20, "8D8C82"), (.58, .20, .41, STONE),
                                 (.43, .41, 1.18, GRANITE), (.60, 1.18, 1.34, STONE),
                                 (.37, 1.34, 1.70, "777A6F"), (.65, 1.70, 1.86, GRANITE),
                                 (.32, 1.86, 2.02, STONE)):
        flat_box(part, frame, -.5 * width, .5 * width, lateral - .5 * width,
                 lateral + .5 * width, height + lo, height + hi, color)


def crossing_signal(part, path_frame, side, height):
    lateral = side * 3.0
    flat_box(part, path_frame, -.24, .24, lateral - .24, lateral + .24,
             height - .08, height + .16, GRANITE)
    directions = [(cos(i * pi / 3), sin(i * pi / 3)) for i in range(6)]
    top = []
    for i in range(14):
        h = height + .08 + i * .251
        bottom = [path_frame.point(.068 * x, lateral + .068 * z, h) for x, z in directions]
        top = [(x, z, up + .251) for x, z, up in bottom]
        color = "CCA648" if i % 2 == 0 else "424746"
        for j, (x, z) in enumerate(directions):
            k = (j + 1) % len(directions)
            vx, vz = path_frame.dx * x - path_frame.dz * z, path_frame.dz * x + path_frame.dx * z
            part.face([bottom[j], bottom[k], top[k], top[j]], color, (vx, vz, 0))
    part.face(top, "424746", (0, 0, 1))
    for slope in (-1, 1):
        for i in range(5):
            v0, v1 = lateral - .48 + i * .192, lateral - .48 + (i + 1) * .192
            beam(part, path_frame, (-.042, v0, height + 3.15 + slope * (v0 - lateral)),
                 (-.042, v1, height + 3.15 + slope * (v1 - lateral)),
                 .122, .138, "CBAD58" if i % 2 == 0 else "4A4B42")
    flat_box(part, path_frame, -.13, .12, lateral - .32, lateral + .32,
             height + 2.34, height + 2.62, "55594F")
    for offset in (-.17, .17):
        tapered_post(part, path_frame.point(-.14, lateral + offset, height + 2.48),
                     path_frame.point(-.213, lateral + offset, height + 2.48),
                     .091, .087, "7C3834")
    if side < 0:
        for i in range(12):
            h = height + .96 + i * .287
            beam(part, path_frame, (.29, lateral - .29, h),
                 (.29 + .016 * i, lateral - .28 + .025 * i, h + .299),
                 .059, .069, "DBBD60" if i % 2 == 0 else "494E40")


def pine_foliage(part, center, radius, seed):
    x, z, h = center
    rings = []
    sides = 6
    for r, dy in ((.66, -.35), (1, .08)):
        points = []
        for i in range(sides):
            angle = 2 * pi * i / sides + seed * .27
            variable = radius * r * (1 + .13 * cos(i * 3.2 + seed))
            points.append((x + variable * cos(angle), z + .77 * variable * sin(angle),
                           h + dy * radius + .06 * radius * sin(i * 2.1 + seed)))
        rings.append(points)
    colors = ("3F5849", "48634D", "516748", "526D53")
    lower, upper = rings
    for i in range(sides):
        j = (i + 1) % sides
        normal = (cos((i + .5) * 2 * pi / sides + seed * .27),
                  sin((i + .5) * 2 * pi / sides + seed * .27), -.4)
        part.face([lower[i], lower[j], upper[j], upper[i]],
                  colors[(i * 3 + seed) % len(colors)], normal)
    for ring, lift, color in ((rings[0], -.57, "3A5444"), (rings[-1], .66, "687852")):
        top = (x + .075 * radius, z, h + lift * radius)
        for a, b in zip(ring, ring[1:] + ring[:1]):
            part.face([a, b, top], color, (0, 0, lift))


def black_pine(part, frame, distance, lateral, base, seed):
    height = 6.7 + (seed * 7 % 5) * .74
    turn = .64 * sin(seed * 2.6)
    lean = .93 if lateral < 0 else -.93
    trunk = [(0, lateral, base - .26), (turn * .22, lateral + lean * .38, base + height * .43),
             (turn, lateral + lean, base + height * .75),
             (turn * .85, lateral + lean * .77, base + height)]
    for i, (a, b) in enumerate(zip(trunk, trunk[1:])):
        tapered_post(part, frame.point(distance + a[0], *a[1:]),
                     frame.point(distance + b[0], *b[1:]),
                     (.298, .207, .126)[i], (.207, .126, .048)[i], "59564A", 6)
    for i, (to_lateral, to_forward, height_ratio) in enumerate((
        (-1.49, -1.37, .67), (1.45, -.86, .81), (-.43, 1.08, .98),
    )):
        start = frame.point(distance + turn * .43, lateral + lean * .68, base + height * (height_ratio - .19))
        end = frame.point(distance + turn + to_forward, lateral + lean + to_lateral, base + height * height_ratio)
        tapered_post(part, start, end, .108, .033, "645F51", 5)
        pine_foliage(part, end, 1.45 + .13 * (i + (seed % 3)), seed + i)


def shrine_path(part):
    approach_ribbon(part, NORTH_APPROACH, 1.74, .063, "989589")
    approach_ribbon(part, TRACK_CROSSING, 1.72, .033, "9A988C")
    approach_ribbon(part, SOUTH_APPROACH, 2.05, .059, "96938B", edge_depth=.26)
    axis = Frame.along(NORTH_APPROACH[1], NORTH_APPROACH[-1])
    torii(part, axis, NORTH_APPROACH[1][2])
    for lateral in (-2.83, 2.83):
        flat_box(part, axis, -1.82, -1.13, lateral - .27, lateral + .27, 18.56, 18.95, GRANITE)
        flat_box(part, axis, -1.71, -1.23, lateral - .217, lateral + .217, 18.94, 19.59, STONE)

    for p, neighbor, side in ((TRACK_CROSSING[0], TRACK_CROSSING[1], -1),
                              (TRACK_CROSSING[-1], TRACK_CROSSING[-2], 1)):
        crossing_signal(part, Frame.along(p, neighbor), side, p[2])

    # Offset the two rows so their skewed mature trunks don't form a perfect
    # avenue. The track approach and gate openings are always left clear.
    for side in (-1, 1):
        next_tree = 6.6 + side * 2.35
        travelled, seed = 0, 10 + side
        for a, b in zip(SOUTH_APPROACH[:-2], SOUTH_APPROACH[1:-1]):
            length = hypot(b[0] - a[0], b[1] - a[1])
            frame = Frame.along(a, b)
            while next_tree <= travelled + length:
                distance = next_tree - travelled
                elevation = a[2] + distance / length * (b[2] - a[2])
                black_pine(part, frame, distance, side * (2.92 + .26 * sin(seed)),
                           elevation, seed)
                next_tree += 21.5 + .60 * sin(seed * 2.8)
                seed += 3
            travelled += length
    gate = SOUTH_APPROACH[-2]
    frame = Frame.along(gate, SOUTH_APPROACH[-1])
    torii(part, frame, gate[2], stone=True)
    for lateral in (-3.38, 3.38):
        stone_lantern(part, frame, lateral, gate[2])


def build_streetscape(part):
    sakurano_shiro_bridge(part)
    shrine_path(part)
