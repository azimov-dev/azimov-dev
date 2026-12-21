import * as THREE from 'three/webgpu'
import { Game } from './Game.js'
import { View } from './View.js'
import { circleIntersectsPolygon } from './utilities/maths.js'

/**
 * The renderer walks the whole scene several times per frame, wherever the camera is.
 * This gives it only what stands near the visible area: the scene's list of children is
 * swapped during the render and put back right after, so nothing else is aware of it.
 */
export class ViewCulling
{
    constructor()
    {
        this.game = Game.getInstance()

        // Covers shadows and heights reaching into the view, and moves between two updates
        this.margin = 8
        this.interval = 6
        this.frame = 0
        this.count = 0
        this.reaches = new WeakMap()
        this.near = []

        this.box = new THREE.Box3()
        this.position = new THREE.Vector3()
        this.position2 = new THREE.Vector2()
    }

    // Radius around the object's own position that contains it, Infinity when it can't be known
    getReach(object)
    {
        const saved = this.reaches.get(object)

        if(saved && saved.children === object.children.length)
            return saved.reach

        let reach = 0

        object.traverse((child) =>
        {
            if(child.isLight || child.isCamera || child.isInstancedMesh || child.count > 1 || child.isSprite || (child.isMesh && !child.frustumCulled))
                reach = Infinity
        })

        if(reach === 0)
        {
            this.box.setFromObject(object)

            if(this.box.isEmpty())
                reach = Infinity
            else
            {
                object.getWorldPosition(this.position)
                reach = Math.hypot(
                    Math.max(this.box.max.x - this.position.x, this.position.x - this.box.min.x),
                    Math.max(this.box.max.z - this.position.z, this.position.z - this.box.min.z)
                )
            }
        }

        this.reaches.set(object, { reach, children: object.children.length })

        return reach
    }

    update()
    {
        const { view, scene } = this.game
        const quad = view.optimalArea.quad2.map((point) => point.offseted)

        this.near = scene.children.filter((object) =>
        {
            const reach = this.getReach(object)

            if(reach === Infinity)
                return true

            this.position2.set(object.position.x, object.position.z)

            return circleIntersectsPolygon(this.position2, reach + this.margin, quad)
        })
        this.count = scene.children.length
    }

    render(callback)
    {
        const { view, scene, reveal } = this.game

        // Other points of view, or the world isn't there yet
        if(view.mode !== View.MODE_DEFAULT || view.cinematic.progress > 0 || !(reveal?.step >= 2))
        {
            this.frame = 0
            return callback()
        }

        if(this.frame++ % this.interval === 0 || this.count !== scene.children.length)
            this.update()

        const all = scene.children
        scene.children = this.near

        try
        {
            callback()
        }
        finally
        {
            scene.children = all
        }
    }
}
