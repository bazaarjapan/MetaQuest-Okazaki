"""Editable vertex-colored geometry and export for the station-area models."""

from hashlib import sha256
import json
import struct

import bpy
from mathutils import Vector

def rgba(hex_color):
    return tuple(int(hex_color[i : i + 2], 16) / 255 for i in (0, 2, 4)) + (1,)


class Part:
    def __init__(self, name, transform):
        self.name = name
        self.transform = transform
        self.vertices = []
        self.vertex_indices = {}
        self.faces = []
        self.face_keys = set()
        self.colors = []

    def vertex_index(self, point):
        key = tuple(round(value, 6) for value in point)
        if key not in self.vertex_indices:
            self.vertex_indices[key] = len(self.vertices)
            self.vertices.append(self.transform(point))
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

    def object(self, material, glazing=None, glass_colors=()):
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
            for poly, key in zip(mesh.polygons, self.colors):
                poly.material_index = int(key in glass_colors)
        return obj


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


def export_landmark_asset(glb_path, metadata_path, *, variable, builder):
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
    metadata_path.write_text(f"// Generated by {builder}.\n"
                             + f"export const {variable} = Object.freeze({json.dumps(asset)});\n",
                             encoding="utf-8")
    print(f"Landmark asset {json.dumps(asset)}; draws={len(primitives)}")
