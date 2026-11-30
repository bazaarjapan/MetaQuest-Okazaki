"""Build the Higashi-Okazaki station and Oto River precinct in Blender 5.x.

Regenerate the editable model, the web GLB and the checked asset metadata:
blender -b --factory-startup --python-exit-code 1 -P scripts/build-higashi-okazaki.py -- --rebuild

Use --export-edited to export the editable file after additional Blender edits.
Reference photos were analyzed by Gemini 4 Carbon and are not used as textures.
"""

import argparse
from hashlib import sha256
import json
import math
from pathlib import Path
import runpy
import struct
import sys

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from lib.blender_mesh import Part, paint_material

# PLATEAU / GSI coordinates in the app's east/up/south frame. The U/V
# measurements below follow the station's surveyed track alignment.
ANCHOR = (1031.03, 18.92, -2876.80)
COS, SIN = math.cos(.345), math.sin(.345)
CONCOURSE = 28.0
METAL = "ADB5BA"
CONCRETE = "BCC1C0"
ASPHALT = "75767A"
CHARCOAL = "333A42"
ROOF = "555A61"
INK = "2B3237"
WHITE = "ECEDE6"
GLASS = ("506B76", "6B8895", "829CA6", "9EB0B5")
TACTILE = "DAB853"


def world_to_blender(point):
    x, z, h = point
    return Vector((x - ANCHOR[0], ANCHOR[2] - z, h - ANCHOR[1]))


def rail_to_blender(point):
    u, v, h = point
    return world_to_blender((ANCHOR[0] + COS * u - SIN * v,
                             ANCHOR[2] + SIN * u + COS * v, h))


def panel(part, line, a, b, bottom, top, color, *, east=False, side=1):
    if east:
        points = [(line, a, bottom), (line, b, bottom), (line, b, top), (line, a, top)]
        normal = (side, 0, 0)
    else:
        points = [(a, line, bottom), (b, line, bottom), (b, line, top), (a, line, top)]
        normal = (0, side, 0)
    part.face(points, color, normal)


def glazing(part, line, start, end, bottom, top, bays, *, east=False, side=1):
    panel(part, line, start, end, bottom, top, INK, east=east, side=side)
    pitch = (end - start) / bays
    rail = bottom + (top - bottom) * .36
    for i in range(bays):
        a = start + i * pitch
        offset = line + side * .021
        panel(part, offset, a + .038, a + pitch - .038, bottom + .07, rail - .035,
              GLASS[i % 2], east=east, side=side)
        panel(part, offset, a + .038, a + pitch - .038, rail + .035, top - .065,
              GLASS[2 + i % 2], east=east, side=side)
        panel(part, offset, a + .012, a + .04, bottom + .05, top - .048,
              METAL, east=east, side=side)


def ribbing(part, line, a, b, h0, h1, pitch, *, east=False, side=1):
    for i in range(math.ceil((b - a) / pitch)):
        start = a + i * pitch
        color = ("535B63", "454E57", "62676C")[i % 3]
        panel(part, line, start, min(start + .053, b), h0, h1, color, east=east, side=side)


def letter(part, font, text, line, center, height, size, color, *, east=False, side=1):
    curve = bpy.data.curves.new("Sign typography", "FONT")
    curve.body = text
    if font is not None:
        curve.font = font
    curve.resolution_u = 2
    obj = bpy.data.objects.new("Temporary sign", curve)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.update()
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = evaluated.to_mesh()
    mesh.calc_loop_triangles()
    points = [vertex.co.copy() for vertex in mesh.vertices]
    xs, ys = [p.x for p in points], [p.y for p in points]
    scale = size / (max(ys) - min(ys))
    um, vm = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    shaped = []
    for p in points:
        h = height + (p.y - vm) * scale
        if east:
            shaped.append((line, center - (p.x - um) * scale * side, h))
        else:
            shaped.append((center + (p.x - um) * scale * side, line, h))
    for triangle in mesh.loop_triangles:
        part.face([shaped[i] for i in triangle.vertices], color, (side, 0, 0) if east else (0, side, 0))
    evaluated.to_mesh_clear()
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.curves.remove(curve)


def swing_mall(part, font):
    # 3-storey south entrance: dark ribbed skin, inset stacked terraces,
    # and a shallow, almost white roof rim as in the finished building.
    base, top = 19.32, 32.48
    part.box(-53.36, 10.39, 29.53, 43.73, base, top, CHARCOAL)
    part.box(-51.32, 10.39, 24.62, 29.53, base, top, "3D454D")
    part.box(-53.49, 10.56, 29.37, 43.93, top, top + .32, "CDD0CC")
    part.box(-51.52, 10.56, 24.47, 29.38, top, top + .32, "CDD0CC")
    part.box(-35.92, -29.74, 28.87, 33.89, top, 33.32, CONCRETE)
    part.box(-53.37, 10.46, 43.42, 43.81, 19.30, 19.72, "9B9C92")
    glazing(part, 43.79, -51.89, 9.67, 19.71, 23.23, 40)
    for i in range(10):
        u = -49.9 + i * 6.24
        part.box(u - .074, u + .074, 43.77, 43.97, 19.71, 23.27, METAL)
    for h0, h1 in ((24.14, 27.62), (28.10, 31.66)):
        # Steel sash is set into a shadow joint. Slender aluminum balcony
        # floors read as real projections in grazing street views.
        glazing(part, 43.81, -30.5, -5.10, h0, h1, 16)
        part.box(-30.85, -4.73, 43.71, 44.20, h0 - .21, h0 + .03, WHITE)
        part.box(-30.79, -4.85, 44.12, 44.20, h0 + .87, h0 + .95, METAL)
        for i in range(10):
            u = -30.76 + i * 2.85
            part.box(u - .024, u + .024, 44.13, 44.20, h0, h0 + .88, METAL)
    part.beam((-27.1, 43.85, 24.48), (-17.22, 43.85, 27.42), .13, .13, "ADB7BA")
    for a, b in ((-53.3, -30.8), (-4.8, 10.38)):
        ribbing(part, 43.799, a, b, 23.36, top - .14, .37)
    for u, normal in ((-53.38, -1), (10.42, 1)):
        rear = 29.54 if normal < 0 else 24.64
        glazing(part, u, rear + 1.60, 43.48, 19.79, 23.24, 10, east=True, side=normal)
        ribbing(part, u + normal * .024, rear + .1, 43.73, 23.32, top - .16, .37, east=True, side=normal)
    letter(part, None, "SWING", 43.84, 2.51, 30.21, .84, WHITE)
    letter(part, None, "MALL", 43.841, 2.55, 29.20, .61, WHITE)
    # Light gray stone walkway and the surviving shallow station canopy.
    part.box(-53.43, 11.95, 43.70, 49.34, 19.13, 19.49, "A9AAA3")
    for u in range(-52, 12, 2):
        panel(part, 49.34, u, u + .035, 19.35, 19.49, "777D7B")
    part.box(-52.02, -4.42, 43.62, 46.99, 23.21, 23.42, "CBCECA")
    for u in (-51.55, -42.02, -32.48, -22.96, -13.43, -4.90):
        part.box(u - .11, u + .11, 46.61, 46.90, 19.41, 23.25, "89908E")
    for u in (-43.21, -9.80, 4.19):
        part.box(u - .58, u + .67, 47.43, 48.55, 19.46, 19.77, "77796F")
        part.box(u - .49, u + .58, 47.54, 48.45, 19.77, 19.82, "736348")
        part.box(u - .06, u + .06, 47.98, 48.08, 19.8, 22.43, "6C594B")
        for du, dv, h in ((-.52, -.25, 22.43), (.47, .23, 22.45), (0, 0, 22.95)):
            shrub(part, u + du, 48.03 + dv, h, .96, "626F51")


def shrub(part, u, v, h, radius, color):
    ring = [(u + radius * math.cos(i * math.tau / 7),
             v + radius * math.sin(i * math.tau / 7), h) for i in range(7)]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        part.face([a, b, (u, v, h + radius * .86)], color, (a[0] + b[0] - 2 * u, a[1] + b[1] - 2 * v, .5))
        part.face([a, b, (u, v, h - radius * .64)], "545F46", (a[0] + b[0] - 2 * u, a[1] + b[1] - 2 * v, -.5))


def east_gate(part, font):
    # Completed east gate. The spanning box sits above the four track lines.
    part.box(-20.8, 10.23, 2.15, 24.09, 26.88, 34.18, CONCRETE)
    part.box(-13.54, 10.23, -22.59, 2.16, 26.88, 34.18, "BFC3C2")
    for u0, u1, v0, v1 in ((-19.95, -18.81, 13.9, 15.31), (-18.9, -17.75, 3.21, 4.66),
                             (7.92, 9.09, 14.16, 15.45), (7.92, 9.09, 3.34, 4.81)):
        part.box(u0, u1, v0, v1, 19.46, 27.02, "9B9D97")
    part.box(-20.94, 10.44, 2.01, 24.25, 33.95, 34.35, WHITE)
    part.box(-13.69, 10.44, -22.75, 2.12, 33.95, 34.35, WHITE)
    part.box(-16.87, -3.57, 5.74, 12.79, 34.28, 34.74, "929D9E")
    part.box(-17.01, -3.44, 5.60, 12.91, 34.68, 34.84, "B7C0C0")
    for side, u in ((-1, -20.84), (1, 10.28)):
        glazing(part, u, 2.42, 23.85, 30.22, 33.30, 13, east=True, side=side)
    glazing(part, -13.572, -22.48, 2.03, 30.22, 33.30, 16, east=True, side=-1)

    # North ascent enclosure and the shallow portal where the S-curve starts.
    part.box(-13.55, 7.94, -22.6, -17.13, 19.36, 27.01, "A8ADAA")
    glazing(part, -22.64, -13.15, 7.72, 21.04, 32.94, 14, side=-1)
    for level in (23.48, 27.77, 30.18):
        part.box(-13.27, 7.86, -22.76, -22.52, level, level + .13, METAL)
    part.beam((-10.91, -22.686, 22.02), (5.34, -22.686, 28.21), .18, .27, "BAC6C5")
    part.beam((-7.84, -22.686, 23.04), (7.39, -22.686, 28.67), .10, .14, "8D9DA2")
    part.box(7.91, 10.34, -21.55, -16.54, CONCOURSE - .46, CONCOURSE, CONCRETE)
    panel(part, 10.249, -21.49, -16.51, CONCOURSE, 31.24, "35444B", east=True)
    for v in (-21.62, -16.48):
        part.box(9.89, 10.56, v - .16, v + .16, CONCOURSE, 31.36, METAL)
    part.box(9.98, 10.58, -21.79, -16.30, 31.22, 32.53, WHITE)
    letter(part, font, "東岡崎駅", 10.60, -19.12, 31.93, .66, INK, east=True)
    letter(part, None, "HIGASHI OKAZAKI", 10.601, -19.12, 31.51, .19, INK, east=True)
    part.box(-20.44, 10.26, 23.94, 24.81, CONCOURSE - .40, CONCOURSE, CONCRETE)
    glazing(part, 24.105, -19.94, 9.61, 28.32, 32.41, 18)
    letter(part, font, "名鉄 東岡崎駅", 24.13, -2.20, 33.24, .63, "455966")


def sample_profile(profile, u):
    for a, b in zip(profile, profile[1:]):
        if a[0] <= u <= b[0]:
            fraction = (u - a[0]) / (b[0] - a[0])
            return tuple(lo + (hi - lo) * fraction for lo, hi in zip(a[1:], b[1:]))
    return profile[0 if u < profile[0][0] else -1][1:]


def strip(part, u0, u1, near0, far0, near1, far1, low, high, color):
    corners = ((u0, near0), (u1, near1), (u1, far1), (u0, far0))
    part.prism([(*p, low) for p in corners], [(*p, high) for p in corners], color)


def platform(part, profile, floor, canopy):
    for (u0, near0, far0), (u1, near1, far1) in zip(profile, profile[1:]):
        strip(part, u0, u1, near0, far0, near1, far1, floor - .93, floor, ASPHALT)
        for a, b in ((near0, near1), (far0, far1)):
            strip(part, u0, u1, a - .035, a + .035, b - .035, b + .035, floor - .52, floor, CONCRETE)
        strip(part, u0, u1, near0 + .26, near0 + .58, near1 + .26, near1 + .58,
              floor + .005, floor + .024, TACTILE)
        strip(part, u0, u1, far0 - .58, far0 - .26, far1 - .58, far1 - .26,
              floor + .005, floor + .024, TACTILE)
    edge, ridge = floor + 4.0, floor + 4.43
    for start, end in canopy:
        segments = [start, *(p[0] for p in profile if start < p[0] < end), end]

        def roof_ring(u):
            left, right = sample_profile(profile, u)
            return [(u, left - .12, edge), (u, right + .12, edge), (u, right + .12, edge + .16),
                    (u, (left + right) / 2, ridge), (u, left - .12, edge + .16)]

        for a, b in zip(segments, segments[1:]):
            part.prism(roof_ring(a), roof_ring(b), ROOF)
            for v0, v1 in zip(sample_profile(profile, a), sample_profile(profile, b)):
                part.beam((a, v0, edge - .064), (b, v1, edge - .064), .145, .22, "66625C")
        count = max(2, round((end - start) / 6.3))
        for i in range(count + 1):
            u = start + .24 + (end - start - .48) * i / count
            left, right = sample_profile(profile, u)
            middle = (left + right) / 2
            for v in (middle - .89, middle + .89):
                part.box(u - .09, u + .09, v - .09, v + .09, floor, edge, "77756A")
            part.beam((u, left + .12, edge - .10), (u, right - .12, edge - .10), .15, .18, "8C8B80")
            if i % 2 == 0:
                part.box(u - .67, u + .67, middle - .30, middle + .26, floor + .32, floor + .44, "7E6249")
                for du in (-.46, .46):
                    part.box(u + du - .07, u + du + .07, middle - .24, middle + .20, floor, floor + .33, INK)


def tracks(part):
    # Four surveyed centrelines, interpolated only inside the station precinct.
    u_values = (-125, -105, -70, -35, 0, 10, 25, 45, 60)
    paths = (
        (5.15, 2.15, -.05, -.02, 0, .34, 1.37, 3.58, 5.23),
        (12.1, 10.01, 8.24, 8.07, 7.83, 7.92, 8.06, 8.25, 8.40),
        (14.8, 13.61, 12.03, 11.93, 11.95, 11.99, 12.05, 12.14, 12.20),
        (18.93, 19.94, 21.73, 21.11, 20.48, 20.21, 19.79, 19.24, 18.56),
    )
    for i, path in enumerate(paths):
        height = 19.47 if i < 2 else 19.96
        profile = list(zip(u_values, path))
        for (u0, v0), (u1, v1) in zip(profile, profile[1:]):
            strip(part, u0, u1, v0 - 1.03, v0 + 1.03, v1 - 1.03, v1 + 1.03,
                  height - .38, height - .08, "797268")
            for side in (-1, 1):
                a, b = v0 + side * .5335, v1 + side * .5335
                strip(part, u0, u1, a - .035, a + .035, b - .035, b + .035,
                      height - .04, height + .085, "6D6260")
                strip(part, u0, u1, a - .035, a + .035, b - .035, b + .035,
                      height + .085, height + .109, "C2BFBA")
        for u in range(u_values[0], u_values[-1]):
            v0, = sample_profile(profile, u)
            v1, = sample_profile(profile, u + .22)
            part.face([(u, v0 - .89, height), (u + .22, v1 - .89, height),
                       (u + .22, v1 + .89, height), (u, v0 + .89, height)], "51504B", (0, 0, 1))
    north = [(-114.3, 4.38, 8.55), (-99, 2.92, 7.90), (-83.5, 1.81, 7.31),
             (-68.2, 1.09, 6.92), (-52.8, .87, 6.98), (-22, 1.07, 6.69), (8.75, 1.75, 6.78)]
    south = [(-91.8, 13.80, 19.14), (-83.7, 13.79, 19.49), (-13.95, 13.34, 19.40),
             (55.78, 13.73, 17.95)]
    platform(part, north, 20.23, [(-113.6, -20.46), (-19.39, -13.60)])
    platform(part, south, 20.97, [(-91.67, -27.92), (10.6, 55.3)])


def north_edge(part):
    # Surveyed former Oka Building frontage. Low hoarding and a simple
    # screened access area reflect the 2026 demolition photos.
    start, end, edge = -111.8, -14.35, -15.46
    for i in range(37):
        a = start + (end - start) * i / 37
        b = start + (end - start) * (i + 1) / 37
        panel(part, edge, a + .026, b - .026, 18.75, 21.05,
              ("CDCFCA", "BDC1BC", "C5C8C1")[i % 3], side=-1)
        panel(part, edge + .016, a + .026, b - .026, 18.75, 21.05, "A8ABA7")
        part.box(a - .033, a + .04, edge - .039, edge + .067, 18.52, 21.17, "848D87")
    part.beam((start, edge, 21.12), (end, edge, 21.12), .09, .09, METAL)
    part.box(-43.7, -18.49, -27.94, -23.45, 18.53, 21.17, "B1B4AD")
    part.box(-43.82, -18.29, -28.09, -23.32, 21.10, 21.38, "858E8C")
    glazing(part, -28.01, -35.15, -19.30, 19.19, 20.82, 9, side=-1)


def scene_model(font_path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    paths = (font_path, Path("C:/Windows/Fonts/YuGothB.ttc"),
             Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"))
    font = next((p for p in paths if p and p.is_file()), None)
    if font is None:
        raise FileNotFoundError("Supply a Japanese font via --font.")
    kanji = bpy.data.fonts.load(str(font))
    finish = paint_material("Metal panels, concrete and timber", .72, .04)
    windows = paint_material("Tinted architectural glazing", .30, .13)
    station = Part("Higashi-Okazaki station and SWING MALL", rail_to_blender)
    swing_mall(station, kanji)
    east_gate(station, kanji)
    tracks(station)
    north_edge(station)
    station.object(finish, windows, set(GLASS))

    river = Part("Oto Riverside Terrace and riverside walks", world_to_blender)
    module = runpy.run_path(str(ROOT / "scripts/build-higashi-okazaki-river.py"))
    module["build_river"](river, {"oto": {
        "deckHeight": CONCOURSE, "northBase": 17.18, "hotelBase": 17.67,
        "parkingBase": 17.95, "southBase": 17.79, "plazaBase": 17.32,
    }})
    river.object(finish, windows, module.get("GLASS_COLORS", ()))
    bpy.data.fonts.remove(kanji)

    scene = bpy.context.scene
    scene["Survey frame"] = "App PLATEAU 2020 / GSI DEM. Footprints referenced against OpenStreetMap contributors."
    scene["Station photographs"] = "https://www.yahagi.co.jp/works/architecture/hotel/swing_mall.html"
    scene["Station construction"] = "https://www.city.okazaki.lg.jp/shisei/vision/1008051/1008104/1008106.html"
    scene["River precinct"] = "https://www.starts.co.jp/tokai/case/development/02/"
    scene["Vision analysis"] = "9 documentary photographs compared by Gemini 4 Carbon."
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.shading.color_type = "VERTEX"
            space.overlay.show_overlays = False
            space.region_3d.view_location = (86, 35, 10)
            space.region_3d.view_distance = 360
            space.region_3d.view_rotation = Vector((-.8, .9, -.58)).to_track_quat("-Z", "Y")


def export(glb_path, metadata_path):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.context.view_layer.objects:
        if obj.type == "MESH":
            obj.select_set(True)
    glb_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(glb_path.resolve()), export_format="GLB",
                             use_selection=True, export_vertex_color="MATERIAL",
                             export_animations=False, export_texcoords=False,
                             export_cameras=False, export_lights=False)
    data = glb_path.read_bytes()
    size = struct.unpack_from("<I", data, 12)[0]
    document = json.loads(data[20:20 + size])
    primitives = [p for mesh in document["meshes"] for p in mesh["primitives"]]
    triangles = sum(document["accessors"][p["indices"]]["count"] // 3 for p in primitives)
    asset = dict(file=glb_path.name, bytes=len(data), sha256=sha256(data).hexdigest(), triangles=triangles)
    if metadata_path:
        metadata_path.write_text("// Generated by scripts/build-higashi-okazaki.py.\n"
                                 + f"export const higashiAsset = Object.freeze({json.dumps(asset)});\n",
                                 encoding="utf-8")
    print(f"Higashi-Okazaki asset {json.dumps(asset)}; draws={len(primitives)}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--blend", type=Path, default=ROOT / "art/higashi-okazaki.blend")
    parser.add_argument("--glb", type=Path, default=ROOT / "public/station/higashi-okazaki.glb")
    parser.add_argument("--metadata", type=Path, default=ROOT / "src/higashi-asset.js")
    parser.add_argument("--font", type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--rebuild", action="store_true")
    mode.add_argument("--export-edited", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    if args.rebuild:
        scene_model(args.font)
        args.blend.parent.mkdir(parents=True, exist_ok=True)
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(args.blend.resolve()), compress=True)
    else:
        bpy.ops.wm.open_mainfile(filepath=str(args.blend.resolve()), load_ui=False, use_scripts=False)
    export(args.glb, args.metadata)


if __name__ == "__main__":
    main()
