"""Build the exterior of Okazaki Commercial High School in Blender 5.x.

blender -b --factory-startup --python-exit-code 1 -P scripts/build-okasho.py -- --rebuild

Use --export-edited to export art/okasho.blend directly. The survey uses
world x east, z south, and h up, in metres, and keeps the production survey
files separate from the editable model.
"""

import argparse
import json
from math import cos, hypot, pi, sin
from pathlib import Path
import sys

import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

ROOT = Path(__file__).resolve().parents[1]
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "scripts"))
from lib.blender_mesh import Part, export_landmark_asset, paint_material

SURVEY = ROOT / "scripts/okasho-campus.json"
WALL = "D6CEBA"
TRIM = "E3DFD1"
FOUNDATION = "96948B"
SASH = "B1B7B1"
REVEAL = "676C66"
GLASS = ("576C75", "667D84", "849297", "8A9DA0", "506770")
ROOF = "95968A"
PAVEMENT = "8F8C83"
PIER = "B89B78"
RAIL = "7D766E"
NET = "6F9A89"
SAND = "BCB294"


def coordinates(anchor):
    x0, h0, z0 = anchor

    def world_to_blender(point):
        x, z, h = point
        return (x - x0, z0 - z, h - h0)

    return world_to_blender


def signed_area(points):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(points, points[1:] + points[:1]))


class Wall:
    """Work in metres along a measured perimeter and out from the wall."""

    def __init__(self, part, a, b, winding):
        self.part = part
        self.a = a
        dx, dz = b[0] - a[0], b[1] - a[1]
        self.length = hypot(dx, dz)
        self.axis = (dx / self.length, dz / self.length)
        self.normal = (self.axis[1] * winding, -self.axis[0] * winding, 0)

    def point(self, along, offset, h):
        return (self.a[0] + self.axis[0] * along + self.normal[0] * offset,
                self.a[1] + self.axis[1] * along + self.normal[1] * offset, h)

    def panel(self, start, end, low, high, color, offset):
        self.part.face([self.point(s, offset, h) for s, h in
                        ((start, low), (end, low), (end, high), (start, high))], color, self.normal)

    def ledge(self, start, end, low, high, front, color, back=-.04):
        corners = ((start, back), (end, back), (end, front), (start, front))
        self.part.prism([self.point(*corner, low) for corner in corners],
                        [self.point(*corner, high) for corner in corners], color)

    def sill(self, start, end, h):
        corners = (self.point(start, .014, h), self.point(end, .014, h),
                   self.point(end, .128, h - .025), self.point(start, .128, h - .025))
        self.part.face(corners, TRIM, (0, 0, 1))
        self.panel(start, end, h - .065, h - .025, TRIM, .128)


def perimeter(part, footprint):
    winding = 1 if signed_area(footprint) > 0 else -1
    return [Wall(part, a, b, winding) for a, b in zip(footprint, footprint[1:] + footprint[:1])]


def window(wall, left, right, bottom, top, variation, split=True):
    wall.panel(left - .035, right + .035, bottom - .04, top + .055, REVEAL, .020)
    wall.panel(left, right, bottom, top, SASH, .038)
    lo, hi = bottom + .067, top - .063
    wall.panel(left + .073, right - .073, lo, hi, GLASS[variation % len(GLASS)], .050)
    if split:
        middle = (left + right) / 2
        wall.panel(middle - .026, middle + .026, lo, hi, SASH, .065)
    bar = lo + (hi - lo) * .37
    wall.panel(left + .073, right - .073, bar - .026, bar + .026, SASH, .065)
    wall.sill(left - .07, right + .07, bottom - .035)


def glazing_row(wall, floor, height, index, *, start=None, end=None, pitch=2.10, fill=.87, split=True):
    start = max(.55, wall.length * .024) if start is None else start
    end = wall.length - start if end is None else end
    count = max(1, round((end - start) / pitch))
    width = (end - start) / count
    for i in range(count):
        middle = start + (i + .5) * width
        bottom, top = floor + height * .27, floor + height * .78
        window(wall, middle - width * fill / 2, middle + width * fill / 2, bottom, top, i + index * 3, split)


def upward_surface(part, points, color):
    # Orient each triangle independently. A reflex vertex at the beginning
    # of a surveyed footprint cannot reliably indicate the polygon winding.
    vertices = [Vector(point) for point in points]
    for triangle in tessellate_polygon([vertices]):
        part.face([vertices[i] for i in triangle], color, (0, 0, 1))


def roof(part, outline, h, color=ROOF):
    upward_surface(part, [(x, z, h) for x, z in outline], color)


def letter(wall, font, text, center, h, size, color, offset):
    curve = bpy.data.curves.new("School name typography", "FONT")
    curve.resolution_u = 3
    curve.font = font
    curve.body = text
    obj = bpy.data.objects.new("Temporary nameplate lettering", curve)
    bpy.context.collection.objects.link(obj)
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = evaluated.to_mesh()
    try:
        mesh.calc_loop_triangles()
        coords = [v.co.copy() for v in mesh.vertices]
        if not coords:
            raise ValueError(f"No visible glyphs in {text}")
        u0, u1 = min(p.x for p in coords), max(p.x for p in coords)
        v0, v1 = min(p.y for p in coords), max(p.y for p in coords)
        scale = size / (v1 - v0)
        flip = 1 if wall.axis[0] * wall.normal[1] - wall.axis[1] * wall.normal[0] > 0 else -1
        points = [wall.point(center + flip * scale * (p.x - (u0 + u1) / 2), offset,
                             h + scale * (p.y - (v0 + v1) / 2)) for p in coords]
        for triangle in mesh.loop_triangles:
            wall.part.face([points[i] for i in triangle.vertices], color, wall.normal)
    finally:
        evaluated.to_mesh_clear()
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.curves.remove(curve)


def north_face(walls):
    width = max(wall.length for wall in walls)
    parallel_walls = [wall for wall in walls if wall.length > width * .62]
    return min(parallel_walls, key=lambda wall: wall.normal[1])


def front_elevation(wall, low, pitch, stories):
    margin = .5
    bays = max(3, round((wall.length - margin * 2) / 7.05))
    room = (wall.length - margin * 2) / bays
    for i in range(bays + 1):
        center = margin + room * i
        wall.ledge(center - .23, center + .23, low - .20, low + pitch * stories + .45, .42, PIER)
    for floor in range(stories):
        h = low + .23 + pitch * floor
        for i in range(bays):
            left = margin + room * i + .40
            right = left + room - .80
            glazing_row(wall, h, pitch, i + floor, start=left, end=right,
                        pitch=1.40, fill=.982, split=False)
            middle = (left + right) / 2
            wall.ledge(middle - .28, middle + .28, h + pitch * .84, h + pitch * .883,
                       .10, "A09A90")
        wall.ledge(.12, wall.length - .12, h + pitch * .243, h + pitch * .269, .26, "C4C3B6")
    right_is_increasing = wall.axis[0] * wall.normal[1] - wall.axis[1] * wall.normal[0] > 0
    first = round(bays * .50)
    for viewer_bay in (first, first + 2):
        first_bay = viewer_bay if right_is_increasing else bays - viewer_bay - 2
        if first_bay + 2 > bays:
            continue
        left = margin + first_bay * room
        mid, right = left + room, left + room * 2
        a = low + .28 + pitch
        b = a + pitch * .91
        wall.ledge(left, right, b, b + .34, .53, PIER)
        wall.part.beam(wall.point(left, .30, b), wall.point(mid, .30, a), .46, .51, PIER)
        wall.part.beam(wall.point(mid, .30, a), wall.point(right, .30, b), .46, .51, PIER)


def classroom(part, building):
    outline = building["outline"]
    low, high = building["base"], building["top"]
    walls = perimeter(part, outline)
    selected = set(building.get("blank", ()))
    stories = building.get("stories", max(1, round((high - low) / 3.55)))
    pitch = (high - low - .54) / stories
    front = north_face(walls) if building.get("accent") else None
    for i, wall in enumerate(walls):
        wall.panel(0, wall.length, low - 1.65, high, building.get("wall", WALL), 0)
        wall.panel(0, wall.length, low - 1.65, low + .38, FOUNDATION, .014)
        wall.ledge(0, wall.length, high - .20, high, .14, building.get("trim", TRIM))
        if wall is front:
            front_elevation(wall, low, pitch, stories)
            continue
        if i in selected or wall.length < 2.8:
            continue
        for floor in range(stories):
            base = low + .23 + pitch * floor
            glazing_row(wall, base, pitch, floor + i, pitch=building.get("pitch", 2.10))
            if i not in building.get("flat", []):
                wall.ledge(.07, wall.length - .07, base + pitch * .84, base + pitch * .84 + .12,
                           .43, building.get("trim", TRIM))
    roof(part, outline, high, building.get("roof", ROOF))
    return walls


def metal_roof(part, outline, eave, high, color):
    if len(outline) != 4 or high < eave + .07:
        roof(part, outline, high, color)
        return
    if hypot(outline[1][0] - outline[0][0], outline[1][1] - outline[0][1]) < hypot(outline[2][0] - outline[1][0], outline[2][1] - outline[1][1]):
        outline = outline[1:] + outline[:1]
    corners = [Vector(p) for p in outline]
    bands = 12
    for i in range(bands):
        a, b = i / bands, (i + 1) / bands
        low, top = eave + (high - eave) * sin(pi * a), eave + (high - eave) * sin(pi * b)
        p0, p1 = corners[0].lerp(corners[3], a), corners[1].lerp(corners[2], a)
        p2, p3 = corners[1].lerp(corners[2], b), corners[0].lerp(corners[3], b)
        part.face([(*p0, low), (*p1, low), (*p2, top), (*p3, top)], color, (0, 0, 1))
        part.face([(*p0, eave - .025), (*p0, low + .008), (*p3, top + .008), (*p3, eave - .025)],
                  "AFB2A8", (*((corners[0] - corners[1]).normalized()), 0))
        part.face([(*p1, eave - .025), (*p2, eave - .025), (*p2, top + .008), (*p1, low + .008)],
                  "AFB2A8", (*((corners[1] - corners[0]).normalized()), 0))
        if i % 2 == 1:
            part.beam((*p0, low + .029), (*p1, low + .029), .064, .056, "A1A8A3")


def gymnasium(part, building):
    outline = building["outline"]
    low, high = building["base"], building["top"]
    walls = perimeter(part, outline)
    eave = high - building.get("eaveOffset", .48)
    if len(outline) != 4:
        eave = high
    for i, wall in enumerate(walls):
        wall.panel(0, wall.length, low - 1.7, eave, building.get("wall", "D1CCBE"), 0)
        wall.panel(0, wall.length, low - 1.7, low + 1.65, "9D9B91", .014)
        wall.ledge(0, wall.length, eave - .25, eave, .21, "A4AAA7")
        if wall.length < 5 or i in building.get("blank", []):
            continue
        count = max(2, round((wall.length - 2.6) / 3.25))
        for j in range(count):
            middle = 1.3 + (j + .5) * (wall.length - 2.6) / count
            h = low + (eave - low) * .62
            window(wall, middle - 1.04, middle + 1.04, h, eave - .68, j + i)
        wall.ledge(.15, wall.length - .15, eave - .45, eave - .33, .48, "AEB1A5")
    metal_roof(part, outline, eave, high, building.get("roof", "A5ACA7"))
    return walls


def facade_entrance(wall, start, end, h):
    """Finish the main entry under a shallow rendered-concrete canopy."""
    wall.panel(start, end, h, h + 2.7, REVEAL, .086)
    count = max(2, round((end - start) / .98))
    for i in range(count):
        width = (end - start) / count
        a, b = start + i * width, start + (i + 1) * width
        wall.panel(a + .04, b - .041, h + .11, h + 2.49, GLASS[(i + 2) % len(GLASS)], .104)
        wall.panel(a + .041, b - .042, h + 1.74, h + 1.78, SASH, .121)
    wall.ledge(start - .32, end + .32, h + 2.88, h + 3.07, 1.42, TRIM)
    wall.ledge(start - .26, end + .26, h - .18, h, 1.46, FOUNDATION)


def solar_panels(part, outline, h):
    a, b, c, d = [Vector(p) for p in outline]
    columns = 39
    rows = 5
    for i in range(columns):
        for j in range(rows):
            def cell(u, v, offset):
                p = a.lerp(b, u).lerp(d.lerp(c, u), v)
                return (*p, h + offset)

            left, right = (i + .02) / columns, (i + .98) / columns
            back, front = (j + .04) / rows, (j + .96) / rows
            part.face([cell(left, back, .224), cell(right, back, .224),
                       cell(right, front, .085), cell(left, front, .085)],
                      ("48595E", "46565E", "4F5C61")[(i + j) % 3], (0, 0, 1))


def gate(part, endpoints, font):
    a, b = endpoints
    wall = Wall(part, a, b, 1)
    for along, h in [(0, a[2]), (wall.length, b[2])]:
        wall.ledge(along - .34, along + .34, h - .22, h + .16, .32, "89877F", -.32)
        wall.ledge(along - .247, along + .247, h + .125, h + 1.86, .24, "969994", -.24)
        wall.ledge(along - .282, along + .282, h + 1.83, h + 1.93, .285, "6F756F", -.285)
        wall.ledge(along - .319, along + .319, h + 1.92, h + 2.08, .32, "A7A69F", -.32)
    h = (a[2] + b[2]) / 2
    left, right = .25, wall.length - .25
    for low, high in ((h + .20, h + .35), (h + 1.20, h + 1.33)):
        wall.ledge(left, right, low, high, .057, RAIL, -.08)
    for i in range(36):
        d = left + (i + .5) * (right - left) / 36
        wall.ledge(d - .024, d + .024, h + .27, h + 1.24, .041, RAIL, -.064)
    center = wall.length * .75
    wall.ledge(center - 1.0, center + 1.0, h + .69, h + 1.10, .083, "D6D6C6", .056)
    letter(wall, font, "岡崎商業高等学校", center, h + .89, .185, "484D46", .086)


def fencing(part, points, top, *, spacing, color=NET):
    for segment, (a, b) in enumerate(zip(points, points[1:])):
        wall = Wall(part, a, b, -1)

        def grade(s):
            return a[2] + (b[2] - a[2]) * (s / wall.length)

        division = max(1, round(wall.length / spacing))
        for i in range(division + 1):
            if i == 0 and segment > 0:
                continue
            s = wall.length * i / division
            h = grade(s)
            part.beam(wall.point(s, 0, h - .17), wall.point(s, 0, h + top),
                      .115 if top > 4 else .065, .102 if top > 4 else .067, color)
        step = .52 if top > 4 else .33
        count = max(1, round(wall.length / step))
        for i in range(count):
            s = (i + .5) * wall.length / count
            h = grade(s)
            w = .015 if top > 4 else .011
            wall.panel(s - w, s + w, h + .15, h + top - .03, color, .009)
            part.face([wall.point(s - w, -.009, h + .15), wall.point(s + w, -.009, h + .15),
                       wall.point(s + w, -.009, h + top - .03), wall.point(s - w, -.009, h + top - .03)],
                      color, tuple(-q for q in wall.normal))
        rows = 16 if top > 4 else 7
        for n in range(1, rows):
            h = n * top / rows
            for side in (-1, 1):
                offset = side * .012
                part.face([wall.point(0, offset, a[2] + h - .011),
                           wall.point(wall.length, offset, b[2] + h - .011),
                           wall.point(wall.length, offset, b[2] + h + .011),
                           wall.point(0, offset, a[2] + h + .011)], color,
                          tuple(side * q for q in wall.normal))
        part.beam(wall.point(0, 0, a[2] + top), wall.point(wall.length, 0, b[2] + top), .064, .055, color)


def river_name(part, endpoints, font):
    a, b = endpoints
    wall = Wall(part, a, b, 1)
    name = "愛知県立岡崎商業高等学校"
    spacing = min(2.12, wall.length / (len(name) + 1))
    start = (wall.length - spacing * (len(name) - 1)) / 2
    left_to_right = wall.axis[0] * wall.normal[1] - wall.axis[1] * wall.normal[0] > 0
    for i, char in enumerate(name if left_to_right else reversed(name)):
        pos = start + i * spacing
        h = a[2] + (b[2] - a[2]) * pos / wall.length + 1.59
        wall.ledge(pos - .46, pos + .46, h - .44, h + .44, .074, "DFDFD4", .018)
        letter(wall, font, char, pos, h, .655, "3B4B4A", .077)


def stone_lantern(part, p):
    x, z, y = p
    for w, lo, hi, color in ((.91, -.09, .16, "888981"), (.58, .15, .28, "A3A397"),
                              (.31, .27, .70, "9A998B"), (.55, .69, .88, "A7A69B"),
                              (.37, .88, 1.18, "818278"), (.64, 1.19, 1.34, "949489"),
                              (.25, 1.34, 1.62, "9C9B8C")):
        part.box(x - w / 2, x + w / 2, z - w / 2, z + w / 2, y + lo, y + hi, color)


def tree(part, origin, height, seed):
    x, z, ground = origin
    phase = seed * .63
    trunk_top = (x + .20 * cos(phase), z + .2 * sin(phase), ground + height * .70)
    part.beam((x, z, ground - .3), trunk_top, .20 + height * .036, .23 + height * .025, "706354")
    color = ("607453", "668460", "6F835A", "526A4E", "537654", "718B61")
    for canopy in range(3):
        angle = phase + canopy * pi * 2 / 3
        spread = 0 if canopy == 2 else height * .20
        cx, cz = x + spread * cos(angle), z + spread * sin(angle)
        ch = ground + height * (.83 if canopy == 2 else .66)
        radius = height * (.23 if canopy == 2 else .249)
        lower = []
        upper = []
        for i in range(6):
            theta = i * pi / 3 + angle
            dx, dz = radius * cos(theta), radius * sin(theta)
            lower.append((cx + dx * .66, cz + dz * .66, ch - radius * .36))
            upper.append((cx + dx, cz + dz, ch + .02 * sin(i * 2.41 + seed)))
        for i in range(6):
            j = (i + 1) % 6
            theta = (i + .5) * pi / 3 + angle
            key = color[(seed + i + canopy) % len(color)]
            part.face([lower[i], lower[j], upper[j], upper[i]], key, (cos(theta), sin(theta), 0))
            part.face([upper[i], upper[j], (cx, cz, ch + radius * .67)],
                      color[(seed + i + canopy + 4) % len(color)], (0, 0, 1))
        part.face(lower, color[(seed + 3) % len(color)], (0, 0, -1))


def font_path(explicit):
    paths = (explicit, Path("C:/Windows/Fonts/NotoSansJP-VF.ttf"),
             Path("C:/Windows/Fonts/YuGothB.ttc"),
             Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"))
    path = next((item for item in paths if item and item.is_file()), None)
    if path is None:
        raise FileNotFoundError("Supply a Japanese font via --font.")
    return path


def model(font_file):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    layout = json.loads(SURVEY.read_text(encoding="utf-8"))
    transform = coordinates(layout["origin"])
    finish = paint_material("Campus masonry, metal and planting", .79, .02)
    glazing = paint_material("Tinted glass with aluminum sashes", .34, .12)
    kanji = bpy.data.fonts.load(str(font_file))

    architecture = Part("Campus exterior | main building, teaching wings and sports halls", transform)
    for building in layout["buildings"]:
        if building.get("kind") == "gym":
            gymnasium(architecture, building)
        else:
            walls = classroom(architecture, building)
        if building.get("accent"):
            front = north_face(walls)
            center = front.length * .513
            facade_entrance(front, center - 2.85, center + 2.85, building["base"] + .78)
        if building.get("solar"):
            solar_panels(architecture, layout["solarRoof"], building["top"])
        if building["name"] == "gymnasium":
            h = building["top"]
            metal_roof(architecture, layout["gymRoof"], h + .035, h + .76, "B7BCB6")
    for link in layout["coveredLinks"]:
        roof(architecture, link["outline"], link["top"] + .026, "AFB7AE")
    architecture.object(finish, glazing, set(GLASS))

    surfaces = Part("Okasho ground finishes", transform)
    for patch in layout["grounds"]["field"]:
        upward_surface(surfaces, patch, SAND)
    for patch in layout["grounds"]["forecourt"]:
        upward_surface(surfaces, patch, PAVEMENT)
    for patch in layout["grounds"]["entrance"]:
        upward_surface(surfaces, patch, "A8A597")
    for patch in layout["grounds"]["beds"]:
        upward_surface(surfaces, patch, "788363")
    surfaces.object(paint_material("Okasho ground finishes", .79, .02))

    grounds = Part("Sakae-cho school grounds | granite gate, green nets and planting", transform)
    gate(grounds, layout["gate"], kanji)
    for fence in layout["fieldNet"]:
        fencing(grounds, fence, 7.4, spacing=5.4)
    perimeter_line = layout["riverFence"]
    fencing(grounds, perimeter_line, 2.30, spacing=3.0)
    a, b = max(zip(perimeter_line, perimeter_line[1:]),
               key=lambda pair: hypot(pair[1][0] - pair[0][0], pair[1][1] - pair[0][1]))
    river_name(grounds, [b, a], kanji)
    for i, (point, height) in enumerate(layout["trees"]):
        tree(grounds, point, height, i)
    stone_lantern(grounds, layout["lantern"])
    grounds.object(finish)
    bpy.data.fonts.remove(kanji)

    scene = bpy.context.scene
    scene["Survey"] = "PLATEAU 2020 exterior shells and Geospatial Information Authority of Japan imagery and terrain."
    scene["Design"] = "Gemini 4 Carbon analyzed seven exterior frames. Only geometric surface treatments are exported."
    scene["Reference gallery"] = "https://okazaki-ch.aichi-c.ed.jp/cms/"
    scene["School aerial source"] = "https://maps.gsi.go.jp/"
    scene["River photograph"] = "https://commons.wikimedia.org/wiki/File:Aichi-Prefectural-Okazaki-Commercial-High-School-1.jpg"
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.shading.color_type = "VERTEX"
            space.overlay.show_overlays = False
            space.region_3d.view_location = (-22, -11, 4.0)
            space.region_3d.view_distance = 278.0
            space.region_3d.view_rotation = Vector((.52, -.62, -.58)).to_track_quat("-Z", "Y")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--blend", type=Path, default=ROOT / "art/okasho.blend")
    parser.add_argument("--glb", type=Path, default=ROOT / "public/station/okasho.glb")
    parser.add_argument("--metadata", type=Path, default=ROOT / "src/okasho-asset.js")
    parser.add_argument("--font", type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--rebuild", action="store_true")
    mode.add_argument("--export-edited", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    if args.rebuild:
        model(font_path(args.font))
        bpy.context.preferences.filepaths.save_version = 0
        args.blend.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(args.blend.resolve()), compress=True)
    else:
        bpy.ops.wm.open_mainfile(filepath=str(args.blend.resolve()), load_ui=False, use_scripts=False)
    export_landmark_asset(args.glb, args.metadata, variable="okashoAsset", builder="scripts/build-okasho.py")


if __name__ == "__main__":
    main()
