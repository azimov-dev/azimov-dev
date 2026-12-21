import * as THREE from 'three/webgpu'
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'

export { mergeGeometries }

/**
 * Copies the triangles of a mesh whose corners all pass the test. x and z, given to the
 * test and found in the result, are those of the mesh's parent (rotation isn't handled).
 */
export const cutGeometry = (mesh, test) =>
{
    const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry
    const position = source.attributes.position
    const kept = []

    for(let i = 0; i < position.count; i += 3)
    {
        let inside = true
        for(let j = i; j < i + 3; j++)
        {
            if(!test(position.getX(j) + mesh.position.x, position.getZ(j) + mesh.position.z))
                inside = false
        }
        if(inside)
            kept.push(i, i + 1, i + 2)
    }

    const geometry = new THREE.BufferGeometry()
    for(const name of [ 'position', 'normal', 'uv' ])
    {
        const attribute = source.attributes[name]
        const array = new Float32Array(kept.length * attribute.itemSize)
        kept.forEach((index, i) =>
        {
            for(let j = 0; j < attribute.itemSize; j++)
                array[i * attribute.itemSize + j] = attribute.getComponent(index, j)
        })
        geometry.setAttribute(name, new THREE.BufferAttribute(array, attribute.itemSize))
    }
    geometry.translate(mesh.position.x, 0, mesh.position.z)

    return geometry
}

/**
 * Extruded shape centered in depth, with every vertex on the same color of the palette
 */
export const extrudeOnPalette = (shapes, depth, paletteUv, creaseAngle = Math.PI / 5) =>
{
    const geometry = toCreasedNormals(new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: false, curveSegments: 10 }), creaseAngle)
    geometry.translate(0, 0, - depth / 2)

    const uv = geometry.attributes.uv
    for(let i = 0; i < uv.count; i++)
        uv.setXY(i, paletteUv[0], paletteUv[1])

    return geometry
}
