"""Minimal glTF reader for a static mesh (numpy only; the download is data, never code)."""
import json
import os
import numpy as np

TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def _local(node):
    if 'matrix' in node:
        return np.array(node['matrix'], float).reshape(4, 4).T
    m = np.eye(4)
    if 'scale' in node:
        m = np.diag(list(node['scale']) + [1.0])
    if 'rotation' in node:
        x, y, z, w = node['rotation']
        r = np.eye(4)
        r[:3, :3] = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
        m = r @ m
    if 'translation' in node:
        t = np.eye(4)
        t[:3, 3] = node['translation']
        m = t @ m
    return m


def read_mesh(folder):
    """All primitives of scene.gltf merged, in world space: positions, uv, triangles."""
    with open(os.path.join(folder, 'scene.gltf'), encoding='utf8') as fh:
        doc = json.load(fh)
    with open(os.path.join(folder, 'scene.bin'), 'rb') as fh:
        blob = fh.read()

    def accessor(i):
        a = doc['accessors'][i]
        view = doc['bufferViews'][a['bufferView']]
        dtype, n = np.dtype(TYPES[a['componentType']]), WIDTH[a['type']]
        stride = view.get('byteStride') or n * dtype.itemsize
        start = view.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.ndarray((a['count'], n), dtype, blob, start, (stride, dtype.itemsize)).copy()

    nodes, world = doc['nodes'], {}

    def walk(i, parent):
        world[i] = parent @ _local(nodes[i])
        for c in nodes[i].get('children', []):
            walk(c, world[i])
    for root in doc['scenes'][doc.get('scene', 0)]['nodes']:
        walk(root, np.eye(4))
    pos, uv, tri, at = [], [], [], 0
    for i, node in enumerate(nodes):
        if 'mesh' not in node:
            continue
        for prim in doc['meshes'][node['mesh']]['primitives']:
            p = accessor(prim['attributes']['POSITION']).astype(float)
            pos.append(p @ world[i][:3, :3].T + world[i][:3, 3])
            uv.append(accessor(prim['attributes']['TEXCOORD_0']).astype(float))
            tri.append(accessor(prim['indices']).reshape(-1, 3).astype(int) + at)
            at += len(p)
    return {'pos': np.vstack(pos), 'uv': np.vstack(uv), 'tri': np.vstack(tri)}
