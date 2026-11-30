"""Build an exterior interpretation of the present-day Okazaki Castle keep.

Blender axes: X east, Y north, Z up, in metres. The scene origin is at the
keep's ground reference. Run with Blender in background mode (see art notes).
"""
import argparse
import hashlib
import json
import math
import random
import struct
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[1]
STONE_TOP = 7.15
HILL_TOP = 7.0
RIDGE = 26.0  # Height above the local hill, EL 52.40 m when placed.


def linear(value):
    return value / 12.92 if value <= .04045 else ((value + .055) / 1.055) ** 2.4


def material(name, color, roughness, metal=0, grain=0):
    rgb = [int(color[index:index + 2], 16) / 255 for index in (0, 2, 4)]
    result = bpy.data.materials.new(name)
    result.diffuse_color = (*map(linear, rgb), 1)
    result.use_nodes = True
    nodes = result.node_tree.nodes
    shader = nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = result.diffuse_color
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metal
    if grain:
        # Tileable pigment and mineral variations, packed as a small texture.
        size = 128
        rng = np.random.default_rng(1367)
        noise = rng.normal(0, .20, (size, size))
        for frequency, amount in ((4, .53), (11, .27), (26, .14), (53, .09)):
            grid = rng.normal(0, 1, (frequency, frequency))
            sample = np.arange(size) / size * frequency
            first = np.floor(sample).astype(int)
            next_cell = (first + 1) % frequency
            weight = sample - first
            weight = weight * weight * (3 - 2 * weight)
            rows = grid[:, first] * (1 - weight) + grid[:, next_cell] * weight
            layer = rows[first, :] * (1 - weight[:, None]) + rows[next_cell, :] * weight[:, None]
            noise += amount * layer
        pixels = np.ones((size, size, 4), dtype=np.float32)
        pixels[:, :, :3] = np.clip(np.array(rgb) * (1 + grain * noise[:, :, None]), 0, 1)
        image = bpy.data.images.new(name + " grain", width=size, height=size, alpha=False)
        image.pixels.foreach_set(pixels.ravel())
        image.pack()
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = image
        result.node_tree.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
    return result


class Mesh:
    """Batch all details into shared material slots before exporting."""
    def __init__(self, materials):
        self.materials = materials
        self.slots = {key: index for index, key in enumerate(materials)}
        self.points = []
        self.faces = []
        self.appearances = []

    def add(self, points, faces, mat, smooth=False):
        start = len(self.points)
        self.points.extend(points)
        self.faces.extend(tuple(start + index for index in face) for face in faces)
        self.appearances.extend([(self.slots[mat], smooth)] * len(faces))

    def quad(self, points, mat, smooth=False):
        self.add(points, [(0, 1, 2, 3)], mat, smooth)

    def grid(self, surface, across, up, mat):
        points = [surface(i / across, j / up) for j in range(up + 1) for i in range(across + 1)]
        stride = across + 1
        faces = [(j * stride + i, j * stride + i + 1, (j + 1) * stride + i + 1, (j + 1) * stride + i)
                 for j in range(up) for i in range(across)]
        self.add(points, faces, mat, True)

    def box(self, x, y, z, w, d, h, mat):
        points = [(x + sx * w / 2, y + sy * d / 2, z + height)
                  for height in (0, h) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        self.add(points, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5),
                          (2, 3, 7, 6), (3, 0, 4, 7)], mat)

    def pipe(self, path, radius, mat, sides=6):
        vertices = []
        for i, point in enumerate(path):
            tangent = Vector(path[min(i + 1, len(path) - 1)]) - Vector(path[max(i - 1, 0)])
            tangent.normalize()
            axis = tangent.cross(Vector((0, 0, 1)))
            if axis.length < .001:
                axis = tangent.cross(Vector((1, 0, 0)))
            axis.normalize()
            other = tangent.cross(axis).normalized()
            vertices.extend(Vector(point) + radius * (math.cos(j * math.tau / sides) * axis
                            + math.sin(j * math.tau / sides) * other) for j in range(sides))
        faces = [(i * sides + j, i * sides + (j + 1) % sides,
                  (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j)
                 for i in range(len(path) - 1) for j in range(sides)]
        self.add(vertices, faces, mat, True)

    def section(self, lower, upper, mat, caps=True):
        n = len(lower)
        faces = [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
        if caps:
            faces += [tuple(range(n - 1, -1, -1)), tuple(range(n, n * 2))]
        self.add(lower + upper, faces, mat)

    def create(self):
        mesh = bpy.data.meshes.new("Castle exterior")
        mesh.from_pydata(self.points, [], self.faces)
        mesh.update()
        model = bpy.data.objects.new("岡崎城天守", mesh)
        bpy.context.collection.objects.link(model)
        for value in self.materials.values():
            mesh.materials.append(value)
        uv = mesh.uv_layers.new(name="UV")
        for face, (slot, smooth) in zip(mesh.polygons, self.appearances):
            face.material_index = slot
            face.use_smooth = smooth
            axis = max(range(3), key=lambda i: abs(face.normal[i]))
            axes = ((1, 2), (0, 2), (0, 1))[axis]
            for li in face.loop_indices:
                point = mesh.vertices[mesh.loops[li].vertex_index].co
                uv.data[li].uv = (point[axes[0]] * .22, point[axes[1]] * .22)
        return model


def rectangle(x, y, width, depth, z):
    return [(x + sx * width / 2, y + sy * depth / 2, z)
            for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def stone_base(mesh, rng, x, y, width, depth, bottom, top, inset):
    base = rectangle(x, y, width, depth, bottom)
    cap = rectangle(x, y, width - inset * 2, depth - inset * 2, top)
    mesh.section(base, cap, "joint")
    for side, origin in enumerate(base):
        a = Vector(origin)
        b = Vector(base[(side + 1) % 4])
        c = Vector(cap[side])
        d = Vector(cap[(side + 1) % 4])
        normal = Vector(((b - a).y, -(b - a).x, 0)).normalized()
        width_side = (b - a).length
        h = top - bottom
        rows = max(2, round(h / .83))
        heights = [i / rows for i in range(rows + 1)]
        def point(u, v, offset):
            return a.lerp(b, u).lerp(c.lerp(d, u), v) + normal * offset
        for row in range(rows):
            low, high = heights[row:row + 2]
            columns = max(3, round(width_side * (1 - .18 * low) / 1.63))
            breaks = [0] + [(i + rng.uniform(-.34, .34)) / columns for i in range(1, columns)] + [1]
            for left, right in zip(breaks, breaks[1:]):
                horizontal_gap = min(.024 / width_side, (right - left) * .12)
                z_gap = .018 / h
                u0, u1 = left + horizontal_gap, right - horizontal_gap
                v0, v1 = low + z_gap, high - z_gap
                # Broken corners and unequal joints give the exposed field stone shape.
                chamfer_u = (u1 - u0) * rng.uniform(.10, .28)
                chamfer_v = (v1 - v0) * rng.uniform(.12, .31)
                skew = rng.uniform(-.24, .24) * (v1 - v0)
                profile = [(u0 + chamfer_u, v0), (u1 - chamfer_u, v0 + skew),
                           (u1, v1 - chamfer_v), (u1 - chamfer_u, v1),
                           (u0 + chamfer_u, v1 + skew), (u0, v0 + chamfer_v)]
                um, vm = (u0 + u1) * .5, (v0 + v1) * .5
                rise = rng.uniform(.048, .145)
                inner = [point(um + (u - um) * .81, vm + (v - vm) * .78, rise) for u, v in profile]
                rim = [point(u, v, .014) for u, v in profile]
                # Outward face winding follows each side of the rectangle.
                faces = [(i, (i + 1) % 6, (i + 1) % 6 + 6, i + 6) for i in range(6)]
                faces += [tuple(range(6, 12))]
                mesh.add(rim + inner, faces, rng.choices(("granite", "warm granite", "grey granite"), (6, 3, 3))[0])


def side_frame(x, y, width, depth, side, along, z, reveal=0):
    """Map local facade width and outward distance to x,y."""
    a = Vector(rectangle(x, y, width, depth, z)[side])
    b = Vector(rectangle(x, y, width, depth, z)[(side + 1) % 4])
    tangent = Vector(((1, 0, 0), (0, 1, 0), (-1, 0, 0), (0, -1, 0))[side])
    return (a + b) * .5 + tangent * along + Vector((tangent.y, -tangent.x, 0)) * reveal


def face_box(mesh, x, y, width, depth, side, along, z, span, proud, high, mat):
    at = side_frame(x, y, width, depth, side, along, z, proud * .24)
    wx, wy = (span, proud) if side % 2 == 0 else (proud, span)
    mesh.box(at.x, at.y, z, wx, wy, high, mat)


def barred_window(mesh, x, y, width, depth, side, offset, z, span, high, bars):
    face_box(mesh, x, y, width, depth, side, offset, z, span, .10, high, "window")
    for row in (z, z + high - .065):
        face_box(mesh, x, y, width, depth, side, offset, row, span + .08, .13, .065, "plaster")
    for bar in range(bars + 1):
        at = offset + span * (bar / bars - .5)
        face_box(mesh, x, y, width, depth, side, at, z + .018, .067, .16, high - .036, "plaster")


def black_skirt(mesh, x, y, width, depth, base, high):
    mesh.box(x, y, base, width + .12, depth + .12, high, "wood")
    for side in range(4):
        span = width if side % 2 == 0 else depth
        columns = math.ceil(span / .48)
        for i in range(columns):
            face_box(mesh, x, y, width + .12, depth + .12, side, (i + .5) / columns * span - span / 2,
                     base, .045, .048, high, "wood edge")
        for z in (base + .10, base + high * .49, base + high - .055):
            face_box(mesh, x, y, width + .12, depth + .12, side, 0, z, span, .078, .065, "wood edge")


def gallery(mesh, x, y, width, depth, z):
    mesh.box(x, y, z, width, depth, .27, "wood")
    for side in range(4):
        span = width if side % 2 == 0 else depth
        posts = math.ceil(span / .62)
        for i in range(posts + 1):
            at = (i / posts - .5) * (span - .11)
            face_box(mesh, x, y, width, depth, side, at, z + .20, .104, .117, 1.08, "wood edge")
        for h in (.36, .78, 1.21):
            face_box(mesh, x, y, width, depth, side, 0, z + h, span, .14, .084, "wood")


def tiled_hip(mesh, x, y, width, depth, eave, upper_width, upper_depth, rise, corner=.31, ribs=1):
    outer = rectangle(x, y, width, depth, eave)
    inner = rectangle(x, y, upper_width, upper_depth, eave + rise)
    for side in range(4):
        next_side = (side + 1) % 4
        # Gentle concave slope with raised and dark-capped eave corners.
        def point(u, v):
            a = Vector(outer[side]).lerp(Vector(outer[next_side]), u)
            b = Vector(inner[side]).lerp(Vector(inner[next_side]), u)
            lift = rise * (.38 * v + .62 * v ** 1.67) + corner * abs(u * 2 - 1) ** 4 * (1 - v) ** 2
            return (*a.lerp(b, v)[:2], eave + lift)
        mesh.grid(point, 12, 6, "tile")
        face_span = width if side % 2 == 0 else depth
        n = max(6, round(face_span / .60 * ribs))
        # The curved ceramic tile ribs are strips with a low raised crown,
        # split into sections along the slope so the eave curvature is intact.
        for i in range(n):
            centre = (i + .5) / n
            def tile(u, v):
                p = point(centre + (u - .5) * .80 / n, v)
                return (p[0], p[1], p[2] + .012 + .069 * math.sin(u * math.pi))
            mesh.grid(tile, 2, 4, "tile nose" if i % 6 == 0 else "tile")
        for row in (.26, .51, .77):
            def tile_course(u, v):
                a, b, c = point(u, row + v * .007)
                return a, b, c + .021
            mesh.grid(tile_course, 10, 1, "tile nose")
        edge = [point(i / 11, 0) for i in range(12)]
        mesh.pipe(edge, .105, "tile nose", 4)
        mesh.pipe([point(0, i / 5) for i in range(6)], .125, "tile nose", 4)
        def soffit(u, v):
            a, b, c = point(u, .007)
            return a, b, c - .268 + v * (.14 + .05 * math.cos(u * n * math.tau))
        mesh.grid(soffit, n * 2, 1, "plaster")


def gable(mesh, x, y, z, span, rise, depth, side=0):
    """Swept triangular hafu with white timber fascia and built-up tile edges."""
    def transform(u, v, height):
        return ((x + u, y + v, height), (x - v, y + u, height),
                (x - u, y - v, height), (x + v, y - u, height))[side]
    segments = 22
    points = []
    for i in range(segments + 1):
        u = i / segments * 2 - 1
        h = rise * (1 - abs(u)) ** 1.31 + .23 * abs(u) ** 6
        points.append((u * span * .5, h))
    for i in range(segments):
        a, b = points[i:i + 2]
        mesh.quad([transform(a[0], 0, z), transform(b[0], 0, z),
                   transform(b[0], 0, z + b[1]), transform(a[0], 0, z + a[1])], "plaster")
    def cover(u, v):
        q = u * 2 - 1
        return transform(q * span / 2, v * depth - .12, z + rise * (1 - abs(q)) ** 1.31
                         + .23 * abs(q) ** 6 + .05 + v * .24)
    mesh.grid(cover, segments, 6, "tile")
    tiles = math.ceil(span / .52)
    for i in range(tiles):
        center = (i + .5) / tiles
        def ridge_tile(u, v):
            a, b, c = cover(center + (u - .5) * .75 / tiles, v)
            return a, b, c + .058 * math.sin(u * math.pi)
        mesh.grid(ridge_tile, 2, 3, "tile")
    trim = [transform(a, -.13, z + b + .045) for a, b in points]
    mesh.pipe(trim, .14, "tile nose")
    mesh.pipe([transform(a, -.105, z + b - .15) for a, b in points], .102, "plaster")
    # Louvered opening and light relief below each large gable peak.
    if rise > 1.65:
        barred_window(mesh, x, y, 0, 0, side, 0, z + .18, span * .20, rise * .36, 6)
        for offset, height in ((-.15, -.02), (.15, -.02), (0, .20)):
            face_box(mesh, x, y, 0, 0, side, offset, z + rise * .64 + height,
                     .19, .144, .23, "plaster")


def shachi(mesh, x, y, z, direction):
    # Compact dark, weathered metal fish-like roof finials.
    base = [(x + direction * a, y, z + b) for a, b in
            [(-.28, .03), (-.10, .42), (.19, .66), (.24, 1.03), (.11, 1.50), (-.09, 1.79)]]
    mesh.pipe(base[:4], .13, "bronze", 7)
    mesh.pipe(base[3:], .079, "bronze", 6)
    mesh.pipe([(x + direction * .20, y - .18, z + 1.29), (x + direction * .33, y, z + 1.65),
               (x + direction * .18, y + .18, z + 1.79)], .058, "bronze", 5)
    mesh.box(x, y, z - .08, .65, .41, .18, "tile nose")


def karahafu(mesh, x, y, base, side):
    # The small cusped eyebrow above the long upper eave.
    def crest(u):
        return .13 + .91 * math.exp(-5.7 * (2 * u - 1) ** 2) + .21 * abs(2 * u - 1) ** 5
    def surface(u, v):
        offset = (u - .5) * 4.60
        return x - side * v * 1.26, y + side * offset, base + crest(u) + v * .25
    mesh.grid(surface, 16, 5, "tile")
    def board(u, v):
        a, b, c = surface(u, 0)
        return a + side * .035, b, base + (c - base) * v - .12
    mesh.grid(board, 16, 1, "plaster")
    mesh.pipe([surface(i / 16, 0) for i in range(17)], .089, "tile nose", 4)


def entrance_canopy(mesh):
    def roof(u, v):
        return (3.68 * (u - .5), 10.02 - 1.24 * v,
                8.83 + .70 * v ** 1.45 + .18 * abs(2 * u - 1) ** 5)
    mesh.grid(roof, 12, 5, "tile")
    for column in range(8):
        center = (column + .5) / 8
        mesh.pipe([roof(center, row / 3) for row in range(4)], .053, "tile", 4)
    mesh.pipe([roof(i / 12, 0) for i in range(13)], .083, "tile nose", 4)


def entrance_steps(mesh):
    profile = [(9.15, 5.04), (9.94, 5.04)]
    for step in range(1, 23):
        y = 9.94 + (step - 1) * .32
        z = 5.04 * (1 - step / 22)
        profile.extend(((y, z), (y + .32, z)))
    profile.append((9.15, 0))
    count = len(profile)
    points = [(x, y, z) for x in (-1.51, 1.51) for y, z in profile]
    faces = [(i, i + count, (i + 1) % count + count, (i + 1) % count) for i in range(count)]
    faces += [tuple(range(count)), tuple(range(count * 2 - 1, count - 1, -1))]
    mesh.add(points, faces, "grey granite")
    for x in (-1.43, 1.43):
        rail = [(x, 10.1, 5.82), (x, 16.82, .99)]
        mesh.pipe(rail, .046, "wood edge", 5)
        for ratio in (0, .29, .59, .89):
            y = rail[0][1] + ratio * (rail[1][1] - rail[0][1])
            z = rail[0][2] + ratio * (rail[1][2] - rail[0][2])
            mesh.box(x, y, z - .90, .075, .075, .90, "wood edge")


def add_keep(mesh, rng):
    # Eave outline narrows into the recessed black gallery, with three roof
    # silhouettes. These exterior levels contain five interior floors.
    stone_base(mesh, rng, 0, 0, 18.5, 20.2, -.34, STONE_TOP, 1.32)
    mesh.box(0, 0, STONE_TOP, 15.55, 16.05, 5.17, "plaster")
    black_skirt(mesh, 0, 0, 15.55, 16.05, STONE_TOP, 2.75)
    for side in range(4):
        for along in ((0,) if side % 2 == 0 else (-5.40, 0, 5.40)):
            barred_window(mesh, 0, 0, 15.55, 16.05, side, along, STONE_TOP + 2.48, 1.67, 1.46, 8)
    tiled_hip(mesh, 0, 0, 18.65, 21.2, 12.32, 11.9, 14.1, 3.45)
    # Large white south gable seen from the keep approach, and its north pair.
    for v, side in ((-10.42, 0), (10.42, 2)):
        gable(mesh, -.48, v, 12.45, 13.25, 4.49, 3.14, side)
    for x, side in ((9.0, 1), (-9.0, 3)):
        gable(mesh, x, .17, 12.45, 13.83, 4.49, 3.45, side)
    mesh.box(0, .16, 13.0, 12.87, 14.95, 4.39, "plaster")
    for side in range(4):
        for along in (-3.0, 2.5):
            barred_window(mesh, 0, .16, 12.87, 14.95, side, along, 15.88, 1.32, 1.32, 7)
    tiled_hip(mesh, 0, .16, 16.4, 19.4, 17.39, 8.7, 10.55, 2.14, .33)
    mesh.box(0, .16, 18.12, 8.72, 11.12, 4.30, "wood")
    gallery(mesh, 0, .16, 10.67, 13.68, 19.33)
    for side in range(4):
        for along in (-2.81, 0, 2.81):
            barred_window(mesh, 0, .16, 8.72, 11.12, side, along, 20.67, 1.40, 1.61, 8)
    mesh.box(0, .16, 22.28, 8.84, 11.29, .14, "plaster")
    tiled_hip(mesh, 0, .16, 11.45, 14.03, 22.42, 7.74, 10.25, 1.54, .42)
    for side in (-1, 1):
        karahafu(mesh, 5.44 * side, .16, 22.49, side)
    # Upper irimoya: two main pitched slopes and full white gable ends.
    ridge_z = RIDGE
    shoulder = 23.96
    def top_panel(sign):
        def surface(u, v):
            y = .16 + (u - .5) * (10.25 + v * .84)
            x = sign * 3.87 * (1 - v)
            z = shoulder + (ridge_z - shoulder) * (.43 * v + .57 * v ** 1.57) + .15 * abs(u * 2 - 1) ** 6 * v
            return x, y, z
        return surface
    for sign in (-1, 1):
        panel = top_panel(sign)
        surface = panel if sign == 1 else lambda u, v: panel(1 - u, v)
        mesh.grid(surface, 18, 8, "tile")
        for i in range(19):
            center = (i + .5) / 19
            def ridge_tile(u, v):
                a, b, c = surface(center + (u - .5) * .75 / 19, v)
                return a, b, c + .058 * math.sin(u * math.pi)
            mesh.grid(ridge_tile, 2, 4, "tile")
    for sign in (-1, 1):
        side = 0 if sign < 0 else 2
        gable(mesh, 0, .16 + sign * 5.34, shoulder - .10, 7.78, ridge_z - shoulder + .13, .59, side)
    mesh.pipe([(0, .16 - 5.53, ridge_z+.13), (0, .16, ridge_z), (0, .16 + 5.53, ridge_z+.13)], .18, "tile nose")
    for y, sign in ((-5.32, 1), (5.62, -1)):
        shachi(mesh, 0, y, ridge_z, sign)
    # Low tiled canopy and door under the lower north facade.
    for x in (-1.46, 1.46):
        mesh.box(x, 9.34, 4.87, .16, .22, 3.83, "wood edge")
    mesh.box(0, 9.21, 5.02, 2.75, .26, 3.85, "wood")
    for z in (5.54, 7.47, 8.46):
        mesh.box(0, 9.34, z, 2.68, .082, .071, "wood edge")
    for x in (-.13, .13):
        mesh.box(x, 9.34, 6.42, .047, .08, .225, "bronze")
    entrance_canopy(mesh)
    entrance_steps(mesh)


def hill(mesh):
    # The app's broad-area DEM smooths out the steep honmaru terrace. Join
    # the measured stone foundation to that terrain within the keep site.
    angles = [index * math.tau / 64 for index in range(64)]
    def ring(rx, south, north, height, unevenness, east_limit, north_notch):
        points = []
        for a in angles:
            dx = rx * math.cos(a) * (1 + .055 * math.cos(a * 5))
            dy = (south if math.sin(a) < 0 else north) * math.sin(a) * (1 + .045 * math.sin(a * 4))
            # The bank turns away from the adjoining surveyed buildings to the
            # southeast, leaving the actual lower ground there exposed.
            if dx > 0 and dy < 0:
                fraction = min(1, max((east_limit - 3) / dx, (north_notch - 6) / dy))
                dx *= fraction
                dy *= fraction
            points.append((3 + dx, 6 + dy, height + unevenness * math.sin(a * 3 + .62)))
        return points
    toe = ring(29, 31, 22, -.8, .26, 12.0, 4.20)
    shoulder = ring(24, 26, 18, 3.16, .55, 9.55, 5.27)
    crest = ring(22, 22, 14.6, HILL_TOP - .18, .18, 9.40, 5.32)
    sides = len(angles)
    banks = [(row * sides + i, row * sides + (i + 1) % sides,
              (row + 1) * sides + (i + 1) % sides, (row + 1) * sides + i)
             for row in range(2) for i in range(sides)]
    mesh.add(toe + shoulder + crest, banks, "hill", True)
    center = (3, 6, HILL_TOP - .05)
    mesh.add(crest + [center], [(index, (index + 1) % len(crest), len(crest)) for index in range(len(crest))],
             "terrace")


def add_annex(mesh, rng, x, y, width, depth, top, eave, gable_side):
    stone_base(mesh, rng, x, y, width + .92, depth + .96, -.55, top, .37)
    mesh.box(x, y, top, width, depth, eave - top, "plaster")
    for side in range(4):
        barred_window(mesh, x, y, width, depth, side, .81, eave - 1.65, 1.37, 1.08, 7)
    tiled_hip(mesh, x, y, width + 1.45, depth + 1.44, eave, width * .59, .35, 1.8, .22, .77)
    fx, fy, _ = side_frame(x, y, width + 1.42, depth + 1.40, gable_side, 0, 0)
    gable(mesh, fx, fy, eave + .02, (width if gable_side % 2 == 0 else depth) * .83, 1.82, 1.45, gable_side)


def setup_preview(model, out):
    bpy.ops.object.camera_add(location=(50, 66, 40))
    camera = bpy.context.object
    camera.rotation_euler = (Vector((3.2, -.2, 17.8)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.lens = 48
    scene = bpy.context.scene
    scene.camera = camera
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 28
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 1280, 1024
    scene.render.resolution_percentage = 100
    scene.world = bpy.data.worlds.new("Okazaki daylight")
    scene.world.use_nodes = True
    nodes = scene.world.node_tree.nodes
    sky = nodes.new("ShaderNodeTexSky")
    sky.sky_type = "HOSEK_WILKIE"
    sky.sun_direction = (-.38, .55, .78)
    scene.world.node_tree.links.new(sky.outputs["Color"], nodes.get("Background").inputs["Color"])
    nodes.get("Background").inputs["Strength"].default_value = .60
    bpy.ops.object.light_add(type="AREA", location=(7, 42, 52))
    light = bpy.context.object
    light.rotation_euler = (Vector((0, 0, 7)) - light.location).to_track_quat("-Z", "Y").to_euler()
    light.data.energy, light.data.shape, light.data.size = 44000, "DISK", 25
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -.67))
    bpy.context.object.name = "Preview ground"
    bpy.context.object.data.materials.append(material("Preview grass", "7d855b", .97, grain=.14))
    scene.render.filepath = str(out)
    scene.render.image_settings.file_format = "PNG"
    model.select_set(True)


def write_asset_metadata(path):
    data = path.read_bytes()
    document = json.loads(data[20:20 + struct.unpack_from("<I", data, 12)[0]])
    triangles = sum(document["accessors"][part["indices"]]["count"] // 3
                    for mesh in document["meshes"] for part in mesh["primitives"])
    meta = {"file": path.name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
            "triangles": triangles}
    dest = ROOT / "src/castle-asset.js"
    dest.write_text("// Generated by scripts/build-okazaki-castle.py.\n"
                    f"export const castleAsset = Object.freeze({json.dumps(meta)});\n", encoding="utf-8")
    print(json.dumps(meta))


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--glb", type=Path, default=ROOT / "public/station/okazaki-castle.glb")
    args.add_argument("--blend", type=Path, default=ROOT / "art/okazaki-castle.blend")
    args.add_argument("--preview", type=Path)
    args = args.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    args.glb = ROOT / args.glb
    args.blend = ROOT / args.blend
    if args.preview:
        args.preview = ROOT / args.preview
    bpy.ops.wm.read_factory_settings(use_empty=True)
    palette = {
        "plaster": material("Lime plaster", "e9e6d9", .91, grain=.045),
        "wood": material("Dark timber cladding", "353839", .84, grain=.20),
        "wood edge": material("Weathered timber edges", "545250", .84, grain=.10),
        "tile": material("Charcoal kawara", "393e43", .65, grain=.13),
        "tile nose": material("Worn ceramic ridge", "5b6062", .63, grain=.12),
        "window": material("Recessed window", "1f282a", .68),
        "bronze": material("Patinated shachi", "36574a", .62, .46, .13),
        "joint": material("Dark stone joints", "656155", .98),
        "granite": material("Natural granite", "9b9583", .96, grain=.27),
        "warm granite": material("Warm mottled granite", "aca087", .96, grain=.27),
        "grey granite": material("Grey mottled granite", "827f73", .96, grain=.29),
        "hill": material("Wooded terrace banks", "8c946d", .98, grain=.27),
        "terrace": material("Castle terrace", "aaa38a", .96, grain=.24),
    }
    mesh = Mesh(palette)
    rng = random.Random(1959)
    add_keep(mesh, rng)
    # The lower south entrance annex and the east well turret preserve the
    # surveyed asymmetry of the compound silhouette.
    add_annex(mesh, rng, -8.75, -10.55, 6.45, 7.70, 5.02, 9.23, 0)
    add_annex(mesh, rng, 15.48, 7.80, 10.40, 9.32, 4.77, 9.92, 1)
    mesh.box(9.85, 5.15, 4.70, 5.15, 5.05, 4.99, "plaster")
    black_skirt(mesh, 9.85, 5.15, 5.15, 5.05, 4.70, 1.40)
    tiled_hip(mesh, 9.85, 5.15, 6.30, 5.85, 9.70, .55, 3.0, 1.78, .16, .66)
    for side in (0, 2):
        barred_window(mesh, 9.85, 5.15, 5.15, 5.05, side, 0, 7.11, 1.12, .92, 6)
    mesh.points = [(x, y, z + HILL_TOP) for x, y, z in mesh.points]
    hill(mesh)
    model = mesh.create()
    model.select_set(True)
    bpy.context.view_layer.objects.active = model
    args.glb.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(args.glb), use_selection=True, export_format="GLB",
                              export_cameras=False, export_lights=False, export_image_format="AUTO")
    if args.glb == ROOT / "public/station/okazaki-castle.glb":
        write_asset_metadata(args.glb)
    model.data.calc_loop_triangles()
    print(f"Castle mesh: {len(model.data.loop_triangles)} triangles, {len(model.data.materials)} material slots")
    setup_preview(model, args.preview or args.blend.with_suffix(".png"))
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(args.blend), compress=True)
    if args.preview:
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
