import { Events } from './Events.js'
import { Game } from './Game.js'

export class Quality
{
    constructor()
    {
        this.game = Game.getInstance()

        this.events = new Events()

        const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
        this.level = isMobile ? 1 : 0 // 0 = highest quality

        // Lighter techniques for the same look, see setPerformance()
        this.performance = false
        const forced = location.search.match(/[?&]perf=([01])/)
        this.performanceForced = forced ? forced[1] === '1' : null

        // Debug
        if(this.game.debug.active)
        {
            const debugPanel = this.game.debug.panel.addFolder({
                title: '⚙️ Quality',
                expanded: false,
            })

            this.game.debug.addButtons(
                debugPanel,
                {
                    low: () =>
                    {
                        this.changeLevel(1)
                    },
                    high: () =>
                    {
                        this.changeLevel(0)
                    },
                },
                'change'
            )
        }
    }

    // Called once the renderer knows its backend. three.js falls back to WebGL 2 where
    // WebGPU is missing (Firefox on Linux for instance), and there the original effects
    // cost several times more, so they are swapped for cheaper versions of the same look:
    // no MSAA, a low resolution blur instead of 25 samples per pixel, a smaller bloom,
    // shadows every other frame and a resolution that adapts to the frame rate.
    // ?perf=0 / ?perf=1 force it off / on.
    setPerformance(isWebGL)
    {
        this.performance = this.performanceForced ?? isWebGL
    }

    // Performance mode: small parts don't cast a shadow of their own, it saves many draw calls
    isTooSmallForShadow(mesh)
    {
        if(!this.performance)
            return false

        if(!mesh.geometry.boundingSphere)
            mesh.geometry.computeBoundingSphere()

        mesh.updateWorldMatrix(true, false)

        return mesh.geometry.boundingSphere.radius * mesh.matrixWorld.getMaxScaleOnAxis() < 0.4
    }

    changeLevel(level = 0)
    {
        // Same
        if(level === this.level)
            return
            
        this.level = level
        this.events.trigger('change', [ this.level ])
    }
}