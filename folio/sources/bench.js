// Test harness, loaded only with ?bench. Runs the real game in the real browser, records
// frame times and sends them (and canvas screenshots) to a local collector on port 8782.
// ?at=career,projects  visits respawn points and takes a screenshot of each
// ?set=name:value,...  overrides for finding costs (see `knobs`)
import { Game } from './Game/Game.js'

const query = new URLSearchParams(location.search)
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const until = async (test) => { while(!test()) await wait(100) }
const post = (path, body) => fetch(`http://127.0.0.1:8782/${path}`, { method: 'POST', mode: 'no-cors', body }).catch(() => {})
const errors = []
const stage = (text) => post('stage', `${(performance.now() / 1000).toFixed(1)}s ${text}`)
addEventListener('error', (event) => { errors.push(event.message); stage(`error ${event.message}`) })
addEventListener('unhandledrejection', (event) => { errors.push(String(event.reason)); stage(`rejection ${event.reason}`) })

// Main thread time per frame, steadier than frame times which are rounded to the display's refresh
const cpu = { time: 0, count: 0 }
const measureCpu = (game) =>
{
    const update = game.ticker.update.bind(game.ticker)
    game.ticker.update = (elapsed) => { const t = performance.now(); update(elapsed); cpu.time += performance.now() - t; cpu.count++ }
}

const record = async (ms, name) =>
{
    await post('mark', '')
    const result = await recordFrames(ms)
    await post('measure', JSON.stringify({ name, ...result }))
    return result
}
const recordFrames = (ms) => new Promise((resolve) =>
{
    cpu.time = cpu.count = 0
    const deltas = []
    let last = performance.now()
    const end = last + ms
    const frame = (now) =>
    {
        deltas.push(now - last)
        last = now
        if(now < end)
            return requestAnimationFrame(frame)
        deltas.sort((a, b) => a - b)
        const at = (q) => +deltas[Math.floor(deltas.length * q)].toFixed(1)
        resolve({ frames: deltas.length, cpu: +(cpu.time / cpu.count).toFixed(1), fps: +(1000 * deltas.length / deltas.reduce((a, b) => a + b, 0)).toFixed(1), median: at(0.5), p90: at(0.9), p99: at(0.99) })
    }
    requestAnimationFrame(frame)
})

export async function run()
{
    const game = Game.getInstance()
    stage('bench loaded')
    const started = performance.now()
    const result = { tag: location.search, errors }
    try
    {
        if(!query.has('compile'))
            await until(() => game.reveal)
        stage('reveal exists')

        // ?compile: the slowest shader programs
        const compiles = []
        if(query.has('compile'))
        {
            await until(() => game.rendering?.renderer?.backend?.gl)
            const backend = game.rendering.renderer.backend
            const create = backend.createRenderPipeline
            backend.createRenderPipeline = function(renderObject, promises)
            {
                const t = performance.now()
                create.call(this, renderObject, promises)
                const { object, material } = renderObject
                compiles.push([ Math.round(performance.now() - t), object.name || object.parent?.name || object.geometry.type, material.name || material.type, renderObject.getNodeBuilderState().fragmentShader.length, `at ${(performance.now() / 1000).toFixed(1)}s` ])
            }
            result.compiles = compiles
        }

        const knobs = {
            slow: (value) => game.ticker.events.on('tick', () => { const end = performance.now() + value; while(performance.now() < end); }, 0),
            day: (value) => { game.dayCycles.override.strength = 1; game.dayCycles.override.progress = value },
            culling: (value) => { if(!value) game.rendering.viewCulling = null },
            shadowEvery: (value) => { game.lighting.shadowInterval = value },
            ratio: (value) => { game.viewport.pixelRatio = value; if(game.rendering.adaptiveResolution) { game.rendering.adaptiveResolution.active = false; game.rendering.adaptiveResolution.ratio = value } game.rendering.resize(); game.viewport.measure = () => {} },
            quality: (value) => game.quality.changeLevel(value),
            post: (value) => { if(!value) game.rendering.render = () => game.rendering.renderer.render(game.scene, game.view.camera) },
            dof: (value) => { game.rendering.cheapDOFPass.node ? game.rendering.cheapDOFPass.node.repeats.value = value : game.rendering.cheapDOFPass.repeats.value = value },
            shadow: (value) => { game.rendering.renderer.shadowMap.enabled = !!value },
            grass: (value) => { game.world.grass.mesh.visible = !!value },
        }

        await until(() => game.reveal?.step === 0 && game.world.intro?.text && game.world.intro.soundButton)
        result.loadSeconds = +(performance.now() / 1000).toFixed(1)
        stage('intro ready')
        const canvas = game.canvasElement
        const shoot = (name) => new Promise((resolve) =>
        {
            const done = async () =>
            {
                game.ticker.events.off('tick', done)
                const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85))
                await post(`shot/${name}`, blob)
                resolve()
            }
            game.ticker.events.on('tick', done, 1000)
        })

        if(query.has('introshot'))
        {
            knobs.ratio(1)
            game.world.intro.label.visible = false
            await wait(2500)
            await shoot('intro')
        }

        await wait(500)
        game.reveal.updateStep(1)
        await until(() => game.reveal.step === 2)
        stage('world shown')
        await wait(1500)

        for(const pair of (query.get('set') || '').split(',').filter(Boolean))
        {
            const [ name, value ] = pair.split(':')
            knobs[name](parseFloat(value))
        }

        measureCpu(game)

        const { renderer } = game.rendering
        result.backend = renderer.backend.isWebGLBackend ? 'webgl2' : 'webgpu'
        {
            const gl = renderer.backend.gl
            const info = gl?.getExtension('WEBGL_debug_renderer_info')
            result.gpu = gl ? gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : ''
        }
        result.canvas = `${canvas.width}x${canvas.height}`

        // ?stages: self time per frame of the renderer's own stages and of the game's tick handlers
        if(query.has('stages'))
        {
            const totals = {}
            const stack = []
            const wrap = (object, name, label) =>
            {
                const original = object[name]
                if(typeof original !== 'function')
                    return
                object[name] = function(...parameters)
                {
                    const entry = { start: performance.now(), children: 0 }
                    stack.push(entry)
                    try { return original.apply(this, parameters) }
                    finally
                    {
                        stack.pop()
                        const total = performance.now() - entry.start
                        totals[label] = totals[label] || [ 0, 0 ]
                        totals[label][0] += total - entry.children
                        totals[label][1]++
                        if(stack.length)
                            stack[stack.length - 1].children += total
                    }
                }
            }
            const methods = (object, label) =>
            {
                const names = new Set()
                for(let proto = object; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto))
                    for(const name of Object.getOwnPropertyNames(proto))
                    {
                        const property = Object.getOwnPropertyDescriptor(proto, name)
                        if(name !== 'constructor' && typeof property.value === 'function' && !property.value.toString().startsWith('class'))
                            names.add(name)
                    }
                for(const name of names)
                    wrap(object, name, `${label}.${name}`)
            }
            methods(renderer.backend, 'backend')
            for(const part of [ '_nodes', '_bindings', '_geometries', '_objects', '_pipelines', '_textures', '_renderLists', '_attributes' ])
                if(renderer[part])
                    methods(renderer[part], part)
            for(const name of [ '_projectObject', '_renderObjectDirect', '_renderObjects', '_renderScene' ])
                wrap(renderer, name, `renderer.${name}`)
            wrap(game.ticker, 'update', 'TICK')
            const gl = renderer.backend.gl
            for(const name of [ 'bufferData', 'bufferSubData', 'blitFramebuffer', 'clear', 'clearBufferfv', 'clientWaitSync', 'getSyncParameter', 'fenceSync', 'readPixels', 'getParameter', 'getError', 'checkFramebufferStatus', 'flush', 'finish', 'texSubImage2D', 'texImage2D', 'drawElements', 'drawArrays', 'drawElementsInstanced', 'invalidateFramebuffer' ])
                wrap(gl, name, `gl.${name}`)
            await wait(600)
            for(const key in totals)
                delete totals[key]
            await new Promise((resolve) => game.ticker.wait(60, resolve))
            const frames = totals.TICK[1]
            result.stages = Object.entries(totals).sort((a, b) => b[1][0] - a[1][0]).slice(0, 22).map(([ key, [ time, count ] ]) => `${(time / frames).toFixed(2)}ms x${(count / frames).toFixed(0)} ${key}`)
        }

        if(query.has('census'))
        {
            const census = { objects: 0, visible: 0, autoMatrix: 0, roots: {} }
            const walk = (object, visible, root) =>
            {
                visible = visible && object.visible
                census.objects++
                census.visible += visible
                census.autoMatrix += visible && object.matrixAutoUpdate
                if(root !== null)
                    census.roots[root] = (census.roots[root] || 0) + visible
                for(const child of object.children)
                    walk(child, visible, root === null ? child.name || child.type : root)
            }
            walk(game.scene, true, null)
            census.roots = Object.entries(census.roots).filter(([ , count ]) => count > 8).sort((a, b) => b[1] - a[1]).slice(0, 30)
            result.census = census
        }

        // ?draws: which objects the draw calls come from, per pass
        if(query.has('draws'))
        {
            const { backend } = renderer
            const draw = backend.draw
            const tally = new Map()
            let time = 0
            let frames = 0
            backend.draw = function(renderObject, info)
            {
                const { object, camera, material } = renderObject
                const pass = camera === game.view.camera ? 'main' : (camera.isOrthographicCamera && camera !== game.view.camera && material.isShadowPassMaterial !== undefined ? 'shadow' : camera.type)
                let root = object
                while(root.parent && root.parent !== game.scene)
                    root = root.parent
                const key = `${pass} | ${root.name || root.type} | ${object.isInstancedMesh ? 'I:' + object.count + ' ' : ''}${object.name || object.geometry.type} | ${material.name || material.type}`
                tally.set(key, (tally.get(key) || 0) + 1)
                const t = performance.now()
                draw.call(this, renderObject, info)
                time += performance.now() - t
            }
            await new Promise((resolve) => game.ticker.wait(11, resolve))
            backend.draw = draw
            const rows = [...tally].map(([ key, count ]) => `${(count / 10).toFixed(1)} ${key}`)
            await post('shot/draws', rows.join('\n'))
            result.drawMs = +(time / 10).toFixed(1)
        }

        // ?cost: turn one thing off at a time and report the median frame time of each
        if(query.has('cost'))
        {
            const { scene, view, world, rendering, viewport } = game
            const renderScene = rendering.render
            const plain = () => { rendering.render = () => renderer.render(scene, view.camera) }
            const setRatio = (ratio) => { viewport.pixelRatio = ratio; rendering.resize() }
            const hide = (object) => [ () => { object.visible = false }, () => { object.visible = true } ]
            const foliage = []
            const others = []
            scene.traverse((object) => { if(object.isInstancedMesh || object.geometry?.isInstancedBufferGeometry || object.count > 1) foliage.push(object) })
            const water = world.waterSurface?.mesh
            const hideAll = (list) =>
            {
                const states = list.map((object) => object.visible)
                return [ () => list.forEach((object) => { object.visible = false }), () => list.forEach((object, i) => { object.visible = states[i] }) ]
            }
            const roots = scene.children.filter((object) => object.visible && !object.isLight && object !== world.grass.mesh && object !== water)
            const shadow = game.lighting.light
            if(rendering.adaptiveResolution)
                rendering.adaptiveResolution.active = false
            const ratio = parseFloat(query.get('ratio') || '0.8')
            if(rendering.adaptiveResolution)
                rendering.adaptiveResolution.ratio = ratio
            setRatio(1)
            const composed = rendering.postProcessing.outputNode
            const output = (node) => { rendering.postProcessing.outputNode = node; rendering.postProcessing.needsUpdate = true }
            const cases = {
                warm: [ () => {}, () => {} ],
                base: [ () => {}, () => {} ],
                noGrass: hide(world.grass.mesh),
                noInstanced: hideAll(foliage),
                noWater: water ? hide(water) : [ () => {}, () => {} ],
                noOthers: hideAll(roots.filter((object) => !foliage.includes(object))),
                noShadow: [ () => { game.quality.performance = false; shadow.shadow.autoUpdate = false; shadow.shadow.needsUpdate = false }, () => { game.quality.performance = true } ],
                noDof: [ () => output(rendering.bloomPass), () => output(composed) ],
                noBloom: [ () => output(rendering.cheapDOFPass), () => output(composed) ],
                ratio05: [ () => setRatio(0.5 / ratio), () => setRatio(1) ],
                noPost: [ plain, () => { rendering.render = renderScene } ],
                nothing: hideAll(scene.children.filter((object) => !object.isLight)),
                base2: [ () => {}, () => {} ],
                noCanvas: [ () => { renderer.domElement.style.display = 'none' }, () => { renderer.domElement.style.display = '' } ],
                noUI: [ () => { for(const child of renderer.domElement.parentElement.children) if(child !== renderer.domElement) child.style.visibility = 'hidden' }, () => { for(const child of renderer.domElement.parentElement.children) child.style.visibility = '' } ],
                noRender: [ () => { rendering.render = () => {} }, () => { rendering.render = renderScene } ],
                noTracks: [ () => { game.tracks._update = game.tracks.update; game.tracks.update = () => {} }, () => { delete game.tracks.update } ],
                emptyPlain: [ () => { cases.nothing[0](); plain() }, () => { cases.nothing[1](); rendering.render = renderScene } ],
            }
            result.instanced = foliage.map((object) => `${object.name || object.parent?.name || '?'}:${object.count}x${Math.round((object.geometry.index?.count ?? object.geometry.attributes.position?.count ?? 0) / 3)}${object.castShadow ? 'S' : ''}${object.frustumCulled ? 'C' : ''}`)
            result.cost = {}
            const wanted = query.get('cost') ? query.get('cost').split(',') : Object.keys(cases)
            for(const name of wanted)
            {
                const [ on, off ] = cases[name]
                on()
                await wait(500)
                await record(1500, name)
                off()
                await wait(200)
            }
            renderer.info.autoReset = false
            renderer.info.reset()
            await new Promise((resolve) => game.ticker.wait(2, resolve))
            result.info = { calls: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles }
        }

        if(!query.has('nofps'))
        {
            await wait(1000)
            result.idle = await record(4000, 'idle')
            const forward = game.inputs.actions.get('forward')
            forward.active = true
            forward.value = 1
            result.drive = await record(5000, 'drive')
            forward.active = false
            forward.value = 0
        }

        // ?still: what moves when the car is parked? Per frame, in mm and thousandths of a degree
        if(query.has('still'))
        {
            const car = game.physicalVehicle
            for(const place of [ null, { x: - 27, y: 1.2, z: 54 } ])
            {
                if(place)
                    car.moveTo(place, 0.9)
                await wait(4000)
                const rows = { y: [], x: [], z: [], yaw: [], pitch: [], roll: [], wheel: [], camera: [], dt: [] }
                const camera = game.view.camera.position.clone()
                const follow = () =>
                {
                    rows.x.push(car.position.x * 1000); rows.y.push(car.position.y * 1000); rows.z.push(car.position.z * 1000)
                    rows.yaw.push(car.yRotation * 57296); rows.pitch.push(car.zRotation * 57296); rows.roll.push(car.xRotation * 57296)
                    rows.wheel.push(game.world.visualVehicle.wheels.items[0].container.position.y * 1000)
                    rows.camera.push(game.view.camera.position.distanceTo(camera) * 1000)
                    rows.dt.push(game.ticker.delta * 1000)
                }
                game.ticker.events.on('tick', follow, 20)
                await wait(4000)
                game.ticker.events.off('tick', follow)
                const text = Object.entries(rows).map(([ name, values ]) =>
                {
                    const steps = values.slice(1).map((value, i) => Math.abs(value - values[i])).sort((a, b) => a - b)
                    return `${name}: range ${(Math.max(...values) - Math.min(...values)).toFixed(1)} step ${steps[Math.floor(steps.length / 2)].toFixed(1)}/${steps[Math.floor(steps.length * 0.95)].toFixed(1)} net ${(values[values.length - 1] - values[0]).toFixed(1)}`
                })
                await stage(`still ${place ? 'road' : 'start'} parked ${car.parked.active} ; ${text.join(' ; ')}`)
            }
        }

        // ?phone: plays with touch events (dom.w3c_touch_events.enabled=1)
        if(query.has('phone'))
        {
            const car = game.physicalVehicle
            const canvas = game.canvasElement
            const touch = (type, x, y) =>
            {
                const point = new Touch({ identifier: 1, target: canvas, clientX: x, clientY: y })
                const list = type === 'touchend' ? [] : [ point ]
                canvas.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: list, targetTouches: list, changedTouches: [ point ] }))
            }
            const center = () => ({ x: game.world.visualVehicle.screenPosition.x * innerWidth, y: game.world.visualVehicle.screenPosition.y * innerHeight })
            const buttons = () => [ ...document.querySelectorAll('.js-touch-buttons .is-visible') ]
            await stage(`phone ${innerWidth}x${innerHeight} ratio ${devicePixelRatio} quality ${game.quality.level} canvas ${canvas.width}x${canvas.height}`)
            for(const [ name, x, y ] of [ [ 'down', 0, 1 ], [ 'up', 0, - 1 ], [ 'right', 1, 0 ], [ 'left', - 1, 0 ] ])
            {
                car.moveTo({ x: - 27, y: 1.2, z: 54 }, 0.9)
                await wait(1200)
                const start = car.position.clone()
                const from = center()
                const reach = innerWidth * 0.4
                touch('touchstart', from.x + x * 60, from.y + y * 60)
                for(let i = 0; i < 15; i++)
                {
                    await wait(100)
                    const now = center()
                    touch('touchmove', now.x + x * reach, now.y + y * reach)
                    if(i === 6 && name === 'down')
                        await shoot('phone-drive')
                }
                const moved = Math.hypot(car.position.x - start.x, car.position.z - start.z)
                const speed = car.speed
                touch('touchend', from.x, from.y)
                await wait(1500)
                await stage(`phone ${name}: mode ${game.inputs.mode} moved ${moved.toFixed(1)} speed ${speed.toFixed(1)}, after lifting the finger ${car.speed.toFixed(1)}`)
            }
            car.moveTo({ x: - 27, y: 1.2, z: 54 }, 0.9)
            await wait(1500)
            let height = 0
            const follow = () => { height = Math.max(height, car.position.y) }
            game.ticker.events.on('tick', follow, 20)
            touch('touchstart', center().x, center().y)
            await wait(100)
            touch('touchend', center().x, center().y)
            await wait(1200)
            game.ticker.events.off('tick', follow)
            await stage(`phone tap on the car: jumps to ${height.toFixed(2)}`)
            // Up to the projects, then its button
            const target = game.world.areas.projects.interactivePoint.position
            const point = { x: target.x, z: target.z ?? target.y }
            await stage(`phone projects point ${point.x} ${point.z}`)
            car.moveTo({ x: point.x - 2, y: 1.2, z: point.z + 1 }, 0)
            await wait(2500)
            await stage(`phone buttons at the projects: ${buttons().map(button => `${button.dataset.name} ${Math.round(button.getBoundingClientRect().width)}x${Math.round(button.getBoundingClientRect().height)}`).join(', ')}`)
            await shoot('phone-point')
            buttons().find(button => button.dataset.name === 'interact')?.click()
            await wait(3500)
            await stage(`phone buttons in the projects: ${buttons().map(button => button.dataset.name).join(', ')}`)
            await shoot('phone-projects')
            buttons().find(button => button.dataset.name === 'close')?.click()
            await wait(2000)
            document.querySelector('.js-menu-trigger').click()
            await wait(1500)
            const wide = [ ...document.querySelectorAll('.js-menu *') ].filter(element => element.getBoundingClientRect().right > innerWidth + 1 && element.getBoundingClientRect().width).length
            await stage(`phone menu: page ${document.documentElement.scrollWidth} wide for ${innerWidth}, ${wide} elements past the edge`)
        }

        // ?wake: parked, does it still react to keys and to being hit?
        if(query.has('wake'))
        {
            const car = game.physicalVehicle
            const body = car.chassis.physical.body
            const key = async (code, time) =>
            {
                dispatchEvent(new KeyboardEvent('keydown', { code, key: code }))
                await wait(time)
                dispatchEvent(new KeyboardEvent('keyup', { code, key: code }))
            }
            for(const [ name, action ] of [
                [ 'drive', () => key('ArrowUp', 700) ],
                [ 'jump', () => key('Space', 200) ],
                [ 'hit', () => body.applyImpulse({ x: 0, y: 12, z: 6 }, true) ],
                [ 'respawn', () => game.player.respawn('landing') ],
            ])
            {
                car.moveTo({ x: - 27, y: 1.2, z: 54 }, 0.9)
                await wait(2200)
                const before = car.parked.active
                const start = car.position.clone()
                let height = 0
                const follow = () => { height = Math.max(height, car.position.y) }
                game.ticker.events.on('tick', follow, 20)
                await action()
                await wait(1800)
                game.ticker.events.off('tick', follow)
                await wait(1500)
                await stage(`wake ${name}: parked before ${before}, moved ${Math.hypot(car.position.x - start.x, car.position.z - start.z).toFixed(1)}, highest ${height.toFixed(2)}, parked again ${car.parked.active}`)
            }
        }

        // ?respawns: does the car stay where it is put?
        if(query.has('respawns'))
        {
            const only = query.get('respawns')
            for(const name of only ? only.split(',') : game.respawns.items.keys())
            {
                const respawn = game.respawns.getByName(name)
                const car = game.physicalVehicle
                car.moveTo(respawn.position, respawn.rotation)
                await wait(1500)
                await stage(`respawn ${name}: moved ${Math.hypot(car.position.x - respawn.position.x, car.position.z - respawn.position.z).toFixed(2)} y ${car.position.y.toFixed(2)} up ${car.upward.y.toFixed(2)} turned ${(Math.atan2(Math.sin(car.yRotation - respawn.rotation), Math.cos(car.yRotation - respawn.rotation)) * 57.3).toFixed(0)}`)
            }
        }

        // ?car: drives on the straight of the circuit and reports how the car behaves
        if(query.has('car'))
        {
            const car = game.physicalVehicle
            const press = (name, active) => { const action = game.inputs.actions.get(name); action.active = active; action.value = active ? 1 : 0 }
            const track = async (label, seconds, keys, sample = 250) =>
            {
                keys.forEach((key) => press(key, true))
                const rows = []
                const end = performance.now() + seconds * 1000
                while(performance.now() < end)
                {
                    await wait(sample)
                    const slip = car.xzSpeed > 0.5 ? Math.asin(Math.max(-1, Math.min(1, car.direction.dot(car.sideward)))) * 57.3 : 0
                    rows.push(`${car.speed.toFixed(1)}/${slip.toFixed(0)}/${(car.yRotation * 57.3).toFixed(0)}@${car.position.x.toFixed(0)},${car.position.z.toFixed(0)}`)
                }
                keys.forEach((key) => press(key, false))
                await stage(`${label}: speed/slip/heading ${rows.join(' ')} | y ${car.position.y.toFixed(2)} contact ${car.wheels.inContactCount} up ${car.upward.y.toFixed(2)} at ${car.position.x.toFixed(0)},${car.position.z.toFixed(0)}`)
            }
            const reset = async () =>
            {
                car.moveTo({ x: - 27, y: 1.2, z: 54 }, 54 / 57.3)
                await wait(900)
            }
            if(query.get('car') === 'truck')
                car.applySettings((await import('./data/vehicles.js')).default.truck)
            game.player.respawn('circuit')
            await wait(3500)
            // ?tune=[{...},...]: only the fast corners, with other settings
            for(const [ i, tune ] of Object.entries(JSON.parse(query.get('tune') || '[]')))
            {
                car.applySettings({ ...car.settings, ...tune })
                for(const [ name, keys, seconds ] of [ [ 'boost turn', [ 'forward', 'boost', 'left' ], 0.9 ], [ 'handbrake', [ 'brake', 'left' ], 0.9 ], [ 'lift off', [ 'left' ], 0.6 ] ])
                {
                    await reset()
                    press('forward', true); press('boost', true)
                    await until(() => car.speed > (tune.from ?? 24))
                    press('forward', false); press('boost', false)
                    await track(`${i} ${name}`, seconds, keys, 150)
                }
            }
            if(query.has('tune'))
                return post('result', JSON.stringify({ ...result, seconds: 0 }))

            await reset()
            await stage(`standing: y ${car.position.y.toFixed(3)} suspension ${car.wheels.items.map((wheel) => wheel.suspensionLength.toFixed(3))}`)
            await track('forward', 2, [ 'forward' ])
            await track('brake', 1, [ 'brake' ])
            await reset()
            await track('turn', 3, [ 'forward', 'left' ])
            await reset()
            await track('boost', 1.75, [ 'forward', 'boost' ])
            await reset()
            await track('boost', 0.75, [ 'forward', 'boost' ])
            await track('boost turn', 1.5, [ 'forward', 'boost', 'left' ])
            await reset()
            await track('boost', 0.75, [ 'forward', 'boost' ])
            await track('handbrake turn', 1.25, [ 'brake', 'left' ])
            await reset()
            press('suspensions', true)
            game.inputs.events.trigger('suspensions', [ game.inputs.actions.get('suspensions') ])
            await track('jump', 0.4, [], 100)
            press('suspensions', false)
            game.inputs.events.trigger('suspensions', [ game.inputs.actions.get('suspensions') ])
            await track('fall', 1, [], 100)
            await wait(1500)
            await track('after jump', 0.5, [])
        }

        // ?lights: the blinkers and the brake lights, then the Konami code twice
        if(query.has('lights'))
        {
            const parts = () => Object.entries(game.world.visualVehicle.parts).filter(([ name ]) => /light|blinker/i.test(name)).map(([ name, part ]) => `${name}:${part.visible}`).join(' ')
            const press = (name, active) => { const action = game.inputs.actions.get(name); action.active = active; action.value = active ? 1 : 0; game.inputs.events.trigger(name, [ action ]) }
            game.physicalVehicle.moveTo({ x: - 27, y: 1.2, z: 54 }, 0.9)
            await wait(800)
            for(const code of [ 'ArrowRight', 'ArrowLeft', 'KeyB' ])
            {
                const rows = []
                dispatchEvent(new KeyboardEvent('keydown', { code, key: code }))
                for(let i = 0; i < 6; i++)
                {
                    await wait(300)
                    rows.push(parts().replace(/[a-zA-Z]+:false ?/g, '').replace(/:true/g, '') || '-')
                    if(i === 0)
                        await shoot(code)
                }
                dispatchEvent(new KeyboardEvent('keyup', { code, key: code }))
                await wait(1200)
                await stage(`lights ${code}: ${rows.join(' | ')} then ${parts()}`)
            }
            for(const name of [ 'truck', 'porsche' ])
            {
                await game.konamiCode.activate()
                await wait(1800)
                await stage(`konami ${game.physicalVehicle.settings.file} y ${game.physicalVehicle.position.y.toFixed(2)} radius ${game.physicalVehicle.wheels.settings.radius}`)
                await shoot(name)
            }
        }

        for(const name of (query.get('at') || '').split(',').filter(Boolean))
        {
            // name of a respawn, or @x:z for any place
            if(name.startsWith('@'))
            {
                const [ x, z, rotation = 0 ] = name.slice(1).split(':').map(parseFloat)
                game.physicalVehicle.moveTo({ x, y: 1.5, z }, rotation)
                await wait(3500)
            }
            else
            {
                game.player.respawn(name)
                const car = game.physicalVehicle
                const rows = []
                let last = performance.now()
                const target = game.respawns.getByName(name).position
                const follow = () =>
                {
                    const now = performance.now()
                    if(rows.length < 90 && Math.hypot(car.position.x - target.x, car.position.z - target.z) < 9)
                        rows.push(`${Math.round(now - last)}ms:${car.position.y.toFixed(2)},${car.upward.y.toFixed(2)},${car.wheels.inContactCount}`)
                    last = now
                }
                game.ticker.events.on('tick', follow, 7)
                await wait(5000)
                game.ticker.events.off('tick', follow)
                if(query.has('trace'))
                    await stage(`trace ${name} ${rows.join(' ')}`)
            }
            await shoot(name)
            stage(`shot ${name}`)
        }
        if(query.has('shot'))
            await shoot('here')
    }
    catch(error)
    {
        errors.push(`${error} ${error?.stack}`)
    }
    result.seconds = +((performance.now() - started) / 1000).toFixed(1)
    if(result.compiles)
    {
        result.compileTotal = result.compiles.reduce((total, item) => total + item[0], 0)
        result.compileCount = result.compiles.length
        result.compiles = result.compiles.sort((a, b) => b[0] - a[0]).slice(0, 14)
    }
    await post('result', JSON.stringify(result))
}
