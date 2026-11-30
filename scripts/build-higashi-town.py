"""Build the Higashi-Okazaki street extension (Blender 5.x).

blender -b --factory-startup --python-exit-code 1 -P scripts/build-higashi-town.py -- --rebuild

Use --export-edited to export the saved model without rebuilding it.
Gemini 4 Carbon compared street and landmark photos. The geometry is vertex
colored, with frontages fitted to PLATEAU and grades sampled from GSI.
"""

import argparse
import json
from pathlib import Path
import runpy
import sys

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from lib.blender_mesh import Part, export_landmark_asset, paint_material

ANCHOR = (1031.03, 18.92, -2876.80)
GLASS = ("536971", "647E86", "759198", "8BA2A8", "B1BFC0")
ALUMINUM = "A5AFAC"
FRAME = "434B4C"
PAVEMENT = ("B39A8A", "C2A998", "A99081", "BCA396")
CURB = "C2C3B8"
TACTILE = "CCAA52"


def world_to_blender(point):
    x, z, h = point
    return Vector((x - ANCHOR[0], ANCHOR[2] - z, h - ANCHOR[1]))


class Frontage:
    """A street-facing wall fitted just outside a retained survey plane."""

    def __init__(self, part, row):
        self.part = part
        self.a = Vector(row["a"])
        delta = Vector(row["b"]) - self.a
        self.width = delta.length
        self.axis = delta.normalized()
        self.normal = Vector(row["normal"]).normalized()
        self.base, self.top = row["base"], row["top"]
        self.normal3 = (*self.normal, 0)

    def point(self, along, height, offset):
        x, z = self.a + self.axis * along + self.normal * offset
        return (x, z, height)

    def panel(self, start, end, low, high, color, offset=.085):
        if end - start < .002 or high - low < .002:
            return
        self.part.face([self.point(start, low, offset), self.point(end, low, offset),
                        self.point(end, high, offset), self.point(start, high, offset)],
                       color, self.normal3)

    def ledge(self, start, end, height, depth, thickness, color):
        a = self.point(start, height, .035)
        b = self.point(end, height, .035)
        c = self.point(end, height, depth)
        d = self.point(start, height, depth)
        self.part.prism([a, b, c, d], [(x, z, h + thickness) for x, z, h in (a, b, c, d)], color)

    def windows(self, start, end, bottom, top, count, index, band=False):
        pitch = (end - start) / count
        for i in range(count):
            a = start + i * pitch
            width = pitch * (.99 if band else .66)
            left = a + (pitch - width) / 2
            right = left + width
            self.panel(left, right, bottom, top, FRAME, .112)
            self.panel(left + .036, right - .036, bottom + .055, top - .052,
                       GLASS[(i + index * 2) % len(GLASS)], .128)
            if width > 1.45:
                mid = (left + right) / 2
                self.panel(mid - .021, mid + .021, bottom + .024, top - .022, ALUMINUM, .145)


def storefront(wall, row):
    low = wall.base
    width = wall.width
    top = min(low + 3.52, wall.top - .35)
    start, end = .26, width - .27
    pilaster = row.get("stone", "8E8981")
    wall.panel(.012, width - .012, low + .01, top + .45, pilaster, .10)
    bays = max(2, round((end - start) / 1.55))
    wall.windows(start, end, low + .22, top - .25, bays, 0, band=True)
    leaf = max(0, round(bays * .53) - 1)
    step = (end - start) / bays
    door0 = start + step * leaf + .04
    door1 = door0 + step - .06
    wall.panel(door0, door1, low + .026, top - .26, FRAME, .151)
    for sign in (0, 1):
        offset = (door1 - door0) / 2 * sign
        wall.panel(door0 + offset + .049, door0 + offset + (door1 - door0) / 2 - .025,
                   low + .15, top - .37, GLASS[1 + sign], .167)
    center = (door0 + door1) / 2
    for x in (center - .085, center + .06):
        wall.panel(x, x + .029, low + .88, low + 1.18, "C6C4B7", .194)
    wall.ledge(start, end, top + .10, .18, .15, "75796F")
    if awning := row.get("awning"):
        a, b = .47, width - .44
        front = top + .06
        back = top + .39
        wall.part.face([wall.point(a, back, .108), wall.point(b, back, .108),
                        wall.point(b, front, .71), wall.point(a, front, .71)], awning, (0, 0, 1))
        wall.panel(a, b, front - .18, front, awning, .712)


def facade(part, row):
    wall = Frontage(part, row)
    panel = row["panel"]
    low, top = wall.base, wall.top
    right = wall.width - .012
    wall.panel(.012, right, low + .012, top - .05, panel)
    upper = low + min(3.92, (top - low) * .56)
    if row.get("shop"):
        storefront(wall, row)
    else:
        wall.ledge(.15, right - .14, min(low + 3.18, top - .38), .25, .14,
                   row.get("stone", "A4A49A"))
        wall.windows(.34, right - .34, low + .90, min(low + 2.80, upper - .20),
                     max(2, round(wall.width / 2.1)), 4)
    high = top - .58
    floors = max(1, round((high - upper) / row.get("floor", 3.16)))
    bay_count = max(2, round(wall.width / row.get("bay", 2.1)))
    for j in range(floors):
        base = upper + (high - upper) / floors * j
        spacing = (high - upper) / floors
        head = base + spacing
        windows_base = base + spacing * .22
        windows_top = base + spacing * .82
        band = row.get("band", False)
        if band:
            wall.panel(.082, right - .062, windows_base - .13, windows_top + .13, "8A9698", .102)
        wall.windows(.27, right - .24, windows_base, windows_top, bay_count, j, band=band)
        wall.panel(.02, right - .02, head - .066, head - .032, row.get("joint", "8E9590"), .098)
    wall.ledge(.012, right, top - .20, .17, .12, row.get("coping", "B8BDB3"))


def sidewalk(part, points):
    # GSI sampled road-aligned centre, inner and outer edges. A thin curb
    # meets the road alongside the vector surface without redrawing its lanes.
    for a, b in zip(points, points[1:]):
        inner, outer = Vector(a["inner"]), Vector(a["outer"])
        next_inner, next_outer = Vector(b["inner"]), Vector(b["outer"])
        length = (next_inner - inner).length
        spans = max(1, round(length / 1.18))

        def surface(p0, p1, q0, q1, color):
            part.face([p0, p1, q1, q0], color, (0, 0, 1))

        top = Vector((0, 0, .12))
        curb_normal = (inner.x - outer.x, inner.y - outer.y, 0)
        part.face([inner, next_inner, next_inner - top, inner - top], CURB, curb_normal)
        grout = Vector((0, 0, .008))
        surface(inner - grout, next_inner - grout, outer - grout, next_outer - grout, "9B8B7C")
        for i in range(spans):
            p0 = inner.lerp(next_inner, i / spans)
            p1 = inner.lerp(next_inner, (i + .985) / spans)
            q0 = outer.lerp(next_outer, i / spans)
            q1 = outer.lerp(next_outer, (i + .985) / spans)
            surface(p0, p1, q0, q1, PAVEMENT[i % len(PAVEMENT)])
            bias = Vector((0, 0, .021))
            surface(p0.lerp(q0, .58) + bias, p1.lerp(q1, .58) + bias,
                    p0.lerp(q0, .66) + bias, p1.lerp(q1, .66) + bias, TACTILE)


def street_lamp(part, x, z, ground, direction):
    pole, lens = "596560", "E3D6A9"
    part.box(x - .09, x + .09, z - .09, z + .09, ground + .04, ground + 5.37, pole)
    part.box(x - .17, x + .17, z - .17, z + .17, ground, ground + .28, CURB)
    arm = Vector(direction).normalized() * .83
    for sign in (-1, 1):
        end = (x + arm.x * sign, z + arm.y * sign, ground + 5.42)
        part.beam((x, z, ground + 5.32), end, .09, .10, pole)
        h = end[2]
        part.box(end[0] - .24, end[0] + .24, end[1] - .16, end[1] + .16, h - .20, h + .04, pole)
        part.box(end[0] - .196, end[0] + .196, end[1] - .137, end[1] + .137, h - .225, h - .196, lens)


def model():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    finish = paint_material("Stone, brick and painted metal", .74, .035)
    windows = paint_material("Glazing and anodized sash", .28, .14)
    data = json.loads((ROOT / "scripts/higashi-town-frontages.json").read_text(encoding="utf-8"))
    street = Part("Meidaiji station street frontages and sidewalks", world_to_blender)
    for row in data["frontages"]:
        facade(street, row)
    for points in data["sidewalks"]:
        sidewalk(street, points)
    for lamp in data["lamps"]:
        street_lamp(street, *lamp)
    street.object(finish, windows, set(GLASS))
    spots = Part("Sakurano-shiro Bridge and Rokusho Shrine approach", world_to_blender)
    build = runpy.run_path(str(ROOT / "scripts/build-higashi-okazaki-streetscape.py"))
    build["build_streetscape"](spots)
    spots.object(finish)
    scene = bpy.context.scene
    scene["Base geometry"] = "PLATEAU 2020 and GSI DEM. Geolocations also use OpenStreetMap contributors."
    scene["Documentary analysis"] = "Gemini 4 Carbon compared streets, Sakuragi Bridge, and Rokusho Shrine photos."
    scene["Street photography"] = "https://machi-ga.com/23_aichi/okazaki-higashiokazakist.html"
    scene["Sakurano-shiro Bridge"] = "https://www.city.okazaki.lg.jp/shisei/machi/1002990/1012419/1003030.html"
    scene["Rokusho Shrine approach"] = "https://www.city.okazaki.lg.jp/_res/projects/default_project/_page_/001/002/882/chuo3.pdf"
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.shading.color_type = "VERTEX"
            space.overlay.show_overlays = False
            space.region_3d.view_location = (5, 130, 5)
            space.region_3d.view_distance = 650
            space.region_3d.view_rotation = Vector((-.8, .8, -.57)).to_track_quat("-Z", "Y")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--blend", type=Path, default=ROOT / "art/higashi-town.blend")
    parser.add_argument("--glb", type=Path, default=ROOT / "public/station/higashi-town.glb")
    parser.add_argument("--metadata", type=Path, default=ROOT / "src/higashi-town-asset.js")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--rebuild", action="store_true")
    mode.add_argument("--export-edited", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    if args.rebuild:
        model()
        args.blend.parent.mkdir(parents=True, exist_ok=True)
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(args.blend.resolve()), compress=True)
    else:
        bpy.ops.wm.open_mainfile(filepath=str(args.blend.resolve()), load_ui=False, use_scripts=False)
    export_landmark_asset(args.glb, args.metadata, variable="higashiTownAsset",
                          builder="scripts/build-higashi-town.py")


if __name__ == "__main__":
    main()
