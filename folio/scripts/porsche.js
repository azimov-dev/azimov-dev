/**
 * Turns models/porsche-911.glb into static/vehicle/porsche.glb, the way VisualVehicle.js
 * expects a car: forward is +x, `chassis` holds the body and its lights, `wheelContainer`
 * holds one wheel. Run with: node scripts/porsche.js
 *
 * "Porsche 911 (930) Turbo 1975" by Lexyc16, CC BY 4.0
 * https://sketchfab.com/3d-models/porsche-911-930-turbo-1975-de1ffd344c41481892511f7fd332c136
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, KHRMaterialsEmissiveStrength } from '@gltf-transform/extensions'
import { draco } from '@gltf-transform/functions'
import { MeshoptSimplifier } from 'meshoptimizer'
import draco3d from 'draco3dgltf'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
await MeshoptSimplifier.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.encoder': await draco3d.createEncoderModule() })
const source = await io.read(path.join(root, '../models/porsche-911.glb'))

// Model to car space. These match the wheels in Physics/PhysicsVehicle.js
const scale = 1.15
const centerX = - 1.093
const centerZ = 0.183 // Between the axles
const ground = - 1.566
const height = 1 // Of the physics body when standing
const toCar = ([ x, y, z ]) => [ (z - centerZ) * scale, (y - ground) * scale - height, - (x - centerX) * scale ]
const toCarDirection = ([ x, y, z ]) => [ z, y, - x ]

const apply = (m, [ x, y, z ], w) => [ 0, 1, 2 ].map(i => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12] * w)
const normalize = (v) => { const l = Math.hypot(...v) || 1; return v.map(c => c / l) }

// Collect triangles per source material, as { position, normal } corners
const collect = (nodes) =>
{
    const result = {}
    for(const node of nodes)
    {
        const matrix = node.getWorldMatrix()
        const scaling = node.getWorldScale()
        for(const primitive of node.getMesh().listPrimitives())
        {
            const positions = primitive.getAttribute('POSITION')
            const normals = primitive.getAttribute('NORMAL')
            const list = result[primitive.getMaterial().getName().replace('Material.', '')] ??= []
            for(const index of primitive.getIndices().getArray())
            {
                // Divided twice by the scale, as the matrix has it once and normals need its inverse
                const normal = normals.getElement(index, []).map((c, i) => c / scaling[i] ** 2)
                list.push({
                    position: toCar(apply(matrix, positions.getElement(index, []), 1)),
                    normal: normalize(toCarDirection(apply(matrix, normal, 0))),
                })
            }
        }
    }
    return result
}

const nodes = source.getRoot().listNodes().filter(node => node.getMesh())
const body = collect(nodes.filter(node => !node.getName().startsWith('wheel_')))
const wheel = collect(nodes.filter(node => node.getName() === 'wheel_A_R')) // x > center, so z < 0 like the model of the original wheel

/**
 * Output
 */
const doc = new Document()
const buffer = doc.createBuffer()
const scene = doc.createScene()
const emissiveStrength = doc.createExtension(KHRMaterialsEmissiveStrength)

const materials = new Map()
const getMaterial = (name, color) =>
{
    if(!materials.has(name))
    {
        const material = doc.createMaterial(name).setMetallicFactor(0).setRoughnessFactor(0.5).setDoubleSided(true)
        if(color)
        {
            // sRGB to linear
            material.setBaseColorFactor([ ...color.match(/\w\w/g).map(c => (parseInt(c, 16) / 255) ** 2.2), 1 ])
        }
        else if(name.startsWith('emissive'))
        {
            material.setBaseColorFactor([ 0, 0, 0, 1 ]).setEmissiveFactor([ 1, 0.2, 0 ]).setExtension('KHR_materials_emissive_strength', emissiveStrength.createEmissiveStrength().setEmissiveStrength(10))
        }
        materials.set(name, material)
    }
    return materials.get(name)
}

const bounds = (corners) =>
{
    const min = [ Infinity, Infinity, Infinity ]
    const max = [ - Infinity, - Infinity, - Infinity ]
    for(const { position } of corners)
        for(let i = 0; i < 3; i++)
        {
            min[i] = Math.min(min[i], position[i])
            max[i] = Math.max(max[i], position[i])
        }
    return { min, max }
}

let total = 0
const createMesh = (name, material, corners, { ratio = 1, uv = () => [ 0.5, 0.5 ], uv1 = null, offset = 0, center = null } = {}) =>
{
    // Weld
    const lookup = new Map()
    const vertices = []
    let indices = new Uint32Array(corners.map(({ position, normal }) =>
    {
        const key = [ ...position.map(c => Math.round(c * 5000)), ...normal.map(c => Math.round(c * 20)) ].join()
        if(!lookup.has(key))
        {
            lookup.set(key, vertices.length)
            vertices.push({ position: position.map((c, i) => c + normal[i] * offset), normal })
        }
        return lookup.get(key)
    }))

    // Simplify
    if(ratio < 1)
    {
        const positions = new Float32Array(vertices.flatMap(vertex => vertex.position))
        const normals = new Float32Array(vertices.flatMap(vertex => vertex.normal))
        indices = MeshoptSimplifier.simplifyWithAttributes(indices, positions, 3, normals, 3, [ 0.4, 0.4, 0.4 ], null, Math.floor(indices.length * ratio / 3) * 3, 0.02, [])[0]
    }

    // Compact
    const used = new Map()
    const kept = []
    const finalIndices = new Uint16Array([ ...indices ].map(index =>
    {
        if(!used.has(index))
        {
            used.set(index, kept.length)
            kept.push(vertices[index])
        }
        return used.get(index)
    }))
    total += finalIndices.length / 3
    console.log(name.padEnd(16), material.getName().padEnd(30), corners.length / 3, '=>', finalIndices.length / 3)

    const box = bounds(corners)
    const accessor = (type, array) => doc.createAccessor().setType(type).setArray(new Float32Array(array)).setBuffer(buffer)
    const local = (position) => center ? position.map((c, i) => c - center[i]) : position
    const primitive = doc.createPrimitive()
        .setMaterial(material)
        .setIndices(doc.createAccessor().setType('SCALAR').setArray(finalIndices).setBuffer(buffer))
        .setAttribute('POSITION', accessor('VEC3', kept.flatMap(vertex => local(vertex.position))))
        .setAttribute('NORMAL', accessor('VEC3', kept.flatMap(vertex => vertex.normal)))
        .setAttribute('TEXCOORD_0', accessor('VEC2', kept.flatMap(vertex => uv(vertex.position, box))))
    if(uv1)
        primitive.setAttribute('TEXCOORD_1', accessor('VEC2', kept.flatMap(vertex => uv1(vertex.position, box))))

    return doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive))
}

const ratioIn = (value, min, max) => Math.min(1, Math.max(0, (value - min) / (max - min)))

// Lights glow from their center: each side has its own
const radial = (axis) => (position, box) =>
{
    const side = Math.sign(position[2])
    const inner = Math.min(...lightSides)
    const outer = Math.max(...lightSides)
    return [ ratioIn(position[2] * side, inner, outer), axis === null ? 0.5 : ratioIn(position[axis], box.min[axis], box.max[axis]) ]
}
let lightSides = [ 0, 1 ]
const light = (name, material, corners, options) =>
{
    lightSides = corners.map(({ position }) => Math.abs(position[2])).reduce(([ a, b ], c) => [ Math.min(a, c), Math.max(b, c) ], [ Infinity, 0 ])
    return createMesh(name, material, corners, { uv: radial(1), ...options })
}

const chassis = doc.createNode('chassis').setTranslation([ 0, height, 0 ])
scene.addChild(chassis)
const left = (corners) => filterTriangles(corners, z => z < 0)
const right = (corners) => filterTriangles(corners, z => z > 0)
const filterTriangles = (corners, test, axis = 2) =>
{
    const result = []
    for(let i = 0; i < corners.length; i += 3)
        if(test((corners[i].position[axis] + corners[i + 1].position[axis] + corners[i + 2].position[axis]) / 3))
            result.push(corners[i], corners[i + 1], corners[i + 2])
    return result
}

const paintUv = (position, box) => [ ratioIn(position[0], box.min[0], box.max[0]), 1 - ratioIn(position[1], box.min[1] + 0.1, box.max[1] - 0.15) ]
const flamesUv = (position, box) => [ ratioIn(position[2], box.min[2], box.max[2]) * 1.3, 1 - ratioIn(position[0], box.min[0], box.max[0]) * 0.9 ]

const orange = getMaterial('emissiveOrangeRadialGradient')
const front = (corners) => filterTriangles(corners, x => x > 0, 0)
const rear = (corners) => filterTriangles(corners, x => x < 0, 0)

const parts = [
    createMesh('bodyPainted', getMaterial('redGradient'), body['001'], { ratio: 0.36, uv: paintUv, uv1: flamesUv }),
    createMesh('trim', getMaterial('porscheTrim', '2b2833'), body['002'], { ratio: 0.25 }),
    createMesh('inside', getMaterial('porscheInside', '1a1720'), body['009'], { ratio: 0.35 }),
    createMesh('glass', getMaterial('porscheGlass', '2f3d5c'), body['014'], { ratio: 0.8 }),
    createMesh('chrome', getMaterial('porscheChrome', 'd9d3dd'), [ ...body['007'], ...body['012'] ], { ratio: 0.6 }),
    createMesh('badge', getMaterial('porscheReflector', '8c1a2b'), [ ...body['003'], ...body['006'] ], {}),
    createMesh('indicators', getMaterial('porscheIndicator', 'c7601f'), [ ...body['011'], ...body['013'] ], { ratio: 0.6 }),
    light('headlights', orange, body['010'], { ratio: 0.6 }),
    // Only visible when used, just over the parts above
    light('blinkerLeft', orange, left([ ...body['011'], ...body['013'] ]), { ratio: 0.6, offset: 0.006 }),
    light('blinkerRight', orange, right([ ...body['011'], ...body['013'] ]), { ratio: 0.6, offset: 0.006 }),
    light('stopLights', orange, body['003'], { offset: 0.006 }),
    light('backLights', orange, body['006'], { offset: 0.006 }),
]
for(const part of parts)
    chassis.addChild(part)

// Wheel, around its center
const box = bounds(Object.values(wheel).flat())
const center = [ (box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2 ]
console.log('wheel', { center, radius: (box.max[1] - box.min[1]) / 2, width: box.max[2] - box.min[2] })
const cylinder = doc.createNode('wheelCylinder')
    .addChild(createMesh('tire', getMaterial('porscheTire', '1f1c26'), wheel['008'], { ratio: 0.6, center }))
    .addChild(createMesh('rim', getMaterial('porscheTrim'), wheel['002'], { ratio: 0.5, center }))
    .addChild(createMesh('rimEdge', getMaterial('porscheChrome'), wheel['005'], { center }))
scene.addChild(doc.createNode('wheelContainer').setTranslation(center).addChild(cylinder))

console.log('body', bounds(Object.values(body).flat()), 'triangles', total)
await doc.transform(draco({ quantizationVolume: 'mesh', quantizePosition: 13, quantizeNormal: 8, quantizeTexcoord: 10 }))
await io.write(path.join(root, 'static/vehicle/porsche.glb'), doc)
