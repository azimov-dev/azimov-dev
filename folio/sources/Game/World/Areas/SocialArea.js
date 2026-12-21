import * as THREE from 'three/webgpu'
import { Game } from '../../Game.js'
import { InteractivePoints } from '../../InteractivePoints.js'
import socialData from '../../../data/social.js'
import { InstancedGroup } from '../../InstancedGroup.js'
import { Area } from './Area.js'
import { View } from '../../View.js'
import { cutGeometry, extrudeOnPalette, mergeGeometries } from '../../utilities/geometry.js'

export class SocialArea extends Area
{
    constructor(model)
    {
        super(SocialArea.setStands(model))

        this.center = this.references.items.get('center')[0].position

        // Debug
        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '👨‍🦲 Social',
                expanded: false,
            })
        }

        this.setLinks()
        this.setFans()
        this.setOnlyFans()
        this.setStatue()
        // this.setFWA()
        this.setAchievement()
    }

    /**
     * Spreads the stands and their icons along the arc according to the links, before the
     * model becomes objects. The model has eight, some icons are replaced and others removed.
     */
    static setStands(model)
    {
        const find = (name) => model.children.find(child => child.name.startsWith(name))
        const center = find('refCenter').position
        const radius = 7.85
        const originals = 8
        const getAngle = (i, count) => i * Math.PI / (count - 1)
        const getX = (angle) => center.x + Math.cos(angle) * radius
        const getZ = (angle) => center.z - Math.sin(angle) * radius

        // Stands
        const ground = find('Cube133')
        const isNear = (i, x, z) => Math.hypot(x - getX(getAngle(i, originals)), z - getZ(getAngle(i, originals))) < 1.6
        const stand = cutGeometry(ground, (x, z) => isNear(0, x, z))
        const rest = cutGeometry(ground, (x, z) =>
        {
            for(let i = 0; i < originals; i++)
            {
                if(isNear(i, x, z))
                    return false
            }
            return true
        })

        const parts = [ rest ]
        const angles = socialData.map((link, i) => getAngle(i, socialData.length))
        for(const angle of angles)
            parts.push(stand.clone().translate(getX(angle) - getX(0), 0, getZ(angle) - getZ(0)))

        ground.geometry = mergeGeometries(parts)
        ground.geometry.translate(- ground.position.x, 0, - ground.position.z)

        const fixed = find('physicalFixed')
        const colliders = fixed.children.filter(child => child.name.startsWith('cuboid') && Math.hypot(child.position.x, child.position.z) > radius - 1)
        colliders.forEach((collider, i) =>
        {
            if(i < angles.length)
                collider.position.set(Math.cos(angles[i]) * radius, collider.position.y, - Math.sin(angles[i]) * radius)
            else
                collider.removeFromParent()
        })

        // Icons
        const x = find('xPhysical')
        const youtube = find('youtubePhysical')
        const icons = {
            Telegram: { mesh: x, original: 0 },
            Instagram: { mesh: youtube, original: 2 },
            Mail: { mesh: find('mailPhysical'), original: 3 },
            GitHub: { mesh: find('gitHubPhysical'), original: 5 },
            LinkedIn: { mesh: find('linkedInPhysical'), original: 6 },
        }

        for(const name of [ 'blueskyPhysical', 'twitchPhysical', 'discordPhysical' ])
            find(name).removeFromParent()

        const paletteUv = [ x.geometry.attributes.uv.getX(0), x.geometry.attributes.uv.getY(0) ]
        const setIcon = (mesh, shapes, width, height) =>
        {
            const depth = 0.24
            mesh.geometry.computeBoundingBox()
            const bottom = mesh.position.y + mesh.geometry.boundingBox.min.y
            mesh.geometry = extrudeOnPalette(shapes, depth, paletteUv)
            mesh.position.y = bottom + height / 2
            const collider = mesh.children.find(child => child.name.startsWith('cuboid'))
            collider.position.set(0, 0, 0)
            collider.scale.set(width, height, depth)
        }

        // Telegram: paper plane
        {
            const toPoints = (points) => points.map(([ px, py ]) => new THREE.Vector2(px, py))
            const plane = new THREE.Shape(toPoints([ [ - 0.95, 0.02 ], [ 0.95, 0.75 ], [ 0.63, - 0.75 ], [ 0.12, - 0.38 ], [ - 0.17, - 0.68 ], [ - 0.36, - 0.17 ] ]))
            plane.holes.push(new THREE.Path(toPoints([ [ - 0.2, - 0.16 ], [ 0.56, 0.42 ], [ - 0.08, - 0.3 ] ])))
            setIcon(x, plane, 1.7, 1.5)
        }

        // Instagram: rounded frame, ring and dot
        {
            const roundedSquare = (target, half, corner) =>
            {
                target.moveTo(- half + corner, - half)
                target.lineTo(half - corner, - half)
                target.absarc(half - corner, - half + corner, corner, - Math.PI / 2, 0)
                target.lineTo(half, half - corner)
                target.absarc(half - corner, half - corner, corner, 0, Math.PI / 2)
                target.lineTo(- half + corner, half)
                target.absarc(- half + corner, half - corner, corner, Math.PI / 2, Math.PI)
                target.lineTo(- half, - half + corner)
                target.absarc(- half + corner, - half + corner, corner, Math.PI, Math.PI * 1.5)
                return target
            }
            const circle = (target, cx, cy, r) => target.absarc(cx, cy, r, 0, Math.PI * 2)

            const frame = roundedSquare(new THREE.Shape(), 0.75, 0.38)
            frame.holes.push(roundedSquare(new THREE.Path(), 0.57, 0.24))
            const ring = circle(new THREE.Shape(), 0, 0, 0.36)
            ring.holes.push(circle(new THREE.Path(), 0, 0, 0.2))
            const dot = circle(new THREE.Shape(), 0.38, 0.38, 0.09)
            setIcon(youtube, [ frame, ring, dot ], 1.5, 1.5)
        }

        socialData.forEach((link, i) =>
        {
            const { mesh, original } = icons[link.name]
            mesh.position.x += getX(angles[i]) - getX(getAngle(original, originals))
            mesh.position.z += getZ(angles[i]) - getZ(getAngle(original, originals))
        })

        return model
    }

    setLinks()
    {
        const radius = 6
        let i = 0

        for(const link of socialData)
        {
            const angle = i * Math.PI / (socialData.length - 1)
            const position = this.center.clone()
            position.x += Math.cos(angle) * radius
            position.y = 1
            position.z -= Math.sin(angle) * radius

            this.interactivePoint = this.game.interactivePoints.create(
                position,
                link.name,
                link.align === 'left' ? InteractivePoints.ALIGN_LEFT : InteractivePoints.ALIGN_RIGHT,
                InteractivePoints.STATE_CONCEALED,
                () =>
                {
                    if(link.url)
                        window.open(link.url, '_blank')
                    else if(link.modal)
                        this.game.modals.open(link.modal)
                },
                () =>
                {
                    this.game.inputs.interactiveButtons.addItems(['interact'])
                },
                () =>
                {
                    this.game.inputs.interactiveButtons.removeItems(['interact'])
                },
                () =>
                {
                    this.game.inputs.interactiveButtons.removeItems(['interact'])
                }
            )
            
            i++
        }
    }

    setFans()
    {
        const baseFan = this.references.items.get('fan')[0]
        baseFan.castShadow = true
        baseFan.receiveShadow = true

        baseFan.position.set(0, 0, 0)

        // Update materials 
        this.game.materials.updateObject(baseFan)

        baseFan.removeFromParent()
        
        this.fans = {}
        this.fans.spawnerPosition = this.references.items.get('onlyFans')[0].position
        this.fans.count = 30
        this.fans.visibleCount = 0
        this.fans.currentIndex = 0
        this.fans.mass = 0.02
        this.fans.objects = []

        const references = []

        for(let i = 0; i < this.fans.count; i++)
        {
            // Reference
            const reference = new THREE.Object3D()

            reference.position.copy(this.fans.spawnerPosition)
            reference.position.y += 99
            reference.needsUpdate = true
            references.push(reference)
            
            // Object
            const object = this.game.objects.add(
                {
                    model: reference,
                    updateMaterials: false,
                    castShadow: false,
                    receiveShadow: false,
                    parent: null,
                },
                {
                    type: 'dynamic',
                    position: reference.position,
                    rotation: reference.quaternion,
                    friction: 0.7,
                    mass: this.fans.mass,
                    sleeping: true,
                    enabled: false,
                    colliders: [ { shape: 'cuboid', parameters: [ 0.45, 0.65, 0.45 ], category: 'object' } ],
                    waterGravityMultiplier: - 1
                },
            )

            this.fans.objects.push(object)
        }

        this.fans.instancedGroup = new InstancedGroup(references, baseFan)

        this.fans.pop = () =>
        {
            const object = this.fans.objects[this.fans.currentIndex]

            const spawnPosition = this.fans.spawnerPosition.clone()
            spawnPosition.x += (Math.random() - 0.5) * 4
            spawnPosition.y += 4 * Math.random()
            spawnPosition.z += (Math.random() - 0.5) * 4
            object.physical.body.setTranslation(spawnPosition)
            object.physical.body.setEnabled(true)
            object.physical.body.setLinvel({ x: 0, y: 0, z: 0 })
            object.physical.body.setAngvel({ x: 0, y: 0, z: 0 })
            object.physical.body.wakeUp()
            // this.game.ticker.wait(1, () =>
            // {
            //     object.physical.body.applyImpulse({
            //         x: (Math.random() - 0.5) * this.fans.mass * 2,
            //         y: Math.random() * this.fans.mass * 3,
            //         z: this.fans.mass * 7
            //     }, true)
            //     object.physical.body.applyTorqueImpulse({ x: 0, y: 0, z: 0 }, true)
            // })

            this.fans.currentIndex = (this.fans.currentIndex + 1) % this.fans.count

            this.fans.visibleCount = Math.min(this.fans.visibleCount + 1, this.fans.count)

            // Sound
            this.game.audio.groups.get('click').play(true)

            // Achievement
            this.game.achievements.setProgress('fan', 1)
        }
    }

    setOnlyFans()
    {
        const interactiveArea = this.game.interactivePoints.create(
            this.references.items.get('onlyFans')[0].position,
            'OnlyFans',
            InteractivePoints.ALIGN_RIGHT,
            InteractivePoints.STATE_CONCEALED,
            () =>
            {
                this.fans.pop()
            },
            () =>
            {
                this.game.inputs.interactiveButtons.addItems(['interact'])
            },
            () =>
            {
                this.game.inputs.interactiveButtons.removeItems(['interact'])
            },
            () =>
            {
                this.game.inputs.interactiveButtons.removeItems(['interact'])
            }
        )
    }

    setStatue()
    {
        this.statue = {}
        this.statue.body = this.references.items.get('statue')[0].userData.object.physical.body
        this.statue.down = false
    }

    setFWA()
    {
        this.fwa = {}

        // Confetti
        let i = 0
        this.fwa.positions = [
            new THREE.Vector3(23.5, 0, -18.5),
            new THREE.Vector3(27, 0, -19.5),
        ]
        const pop = () =>
        {
            i++
            const position = this.fwa.positions[i % this.fwa.positions.length]
            this.game.world.confetti.pop(position)
            
            setTimeout(pop, 500 + Math.random() * 1500)
        }
        setTimeout(pop, 2000)
        
        // Interactive points
        game.interactivePoints.temporaryHide()

        // Input => start
        this.game.inputs.addActions([
            { name: 'startFWA', categories: [ 'intro', 'modal', 'menu', 'racing', 'cinematic', 'wandering' ], keys: [ 'Keyboard.k' ] },
            { name: 'winFWA', categories: [ 'intro', 'modal', 'menu', 'racing', 'cinematic', 'wandering' ], keys: [ 'Keyboard.j' ] },
        ])
        this.game.inputs.events.on('startFWA', (action) =>
        {
            if(action.active)
            {
                // View
                game.view.zoom.baseRatio = 0.55
                game.view.zoom.ratio = 0.55
                game.view.zoom.smoothedRatio = 0.55
                game.view.focusPoint.position.set(25, 0, -19.2)
                game.view.focusPoint.isTracking = false
                window.setTimeout(() =>
                {
                    this.game.view.setMode(View.MODE_FREE)
                }, 1000)

                // Weather
                this.game.weather.override.start(
                    {
                        humidity: 0,
                        electricField: 0,
                        clouds: 0,
                        wind: 0
                    },
                    0
                )
        
                // Day cycles
                this.game.dayCycles.override.start(
                    {
                        progress: 0.87
                    },
                    0
                )
                
                // Buttons
                document.querySelector('.js-menu-trigger').style.display = 'none'
                document.querySelector('.js-map-trigger').style.display = 'none'
            }
        })
        this.game.inputs.events.on('winFWA', (action) =>
        {
            if(action.active)
            {
                this.game.achievements.setProgress('foty', 1)
            }
        })
    }

    setAchievement()
    {
        this.events.on('boundingIn', () =>
        {
            this.game.achievements.setProgress('areas', 'social')
        })
    }

    update()
    {
        if(this.fans.visibleCount)
        {
            let allFansSleeping = true
            for(const fan of this.fans.objects)
                allFansSleeping = allFansSleeping && fan.physical.body.isSleeping()

            if(!allFansSleeping)
                this.fans.instancedGroup.updateBoundings()
        }
    
        if(this.statue && !this.statue.down && !this.statue.body.isSleeping())
        {
            const statueUp = new THREE.Vector3(0, 1, 0)
            statueUp.applyQuaternion(this.statue.body.rotation())
            if(statueUp.y < 0.25)
            {
                this.statue.down = true
                this.game.achievements.setProgress('statueDown', 1)
            }
        }

        for(const object of this.fans.objects)
        {
            if(!object.physical.body.isSleeping() && object.physical.body.isEnabled())
                object.visual.object3D.needsUpdate = true
        }
    }
}