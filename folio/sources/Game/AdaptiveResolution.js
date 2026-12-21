import { Game } from './Game.js'

/**
 * Lowers the rendering resolution when frames take too long and raises it back when there
 * is room, once per second at most. After a level proves too slow it isn't tried again for
 * a while, so that it doesn't go back and forth.
 */
export class AdaptiveResolution
{
    constructor()
    {
        this.game = Game.getInstance()

        this.min = 0.5
        this.ratio = this.game.viewport.pixelRatio
        this.durations = []
        this.elapsed = 0
        this.last = null
        this.tooSlow = Infinity
        this.tooSlowUntil = 0
        this.steadyUntil = 0
        this.before = null
        this.active = true

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 997)
    }

    update()
    {
        const now = this.game.ticker.elapsed
        const duration = this.last === null ? 0 : now - this.last
        this.last = now

        // Paused tab or stall
        if(duration <= 0 || duration > 0.5 || !this.active)
            return

        this.durations.push(duration)
        this.elapsed += duration

        if(this.elapsed < 1)
            return

        const median = this.durations.sort((a, b) => a - b)[this.durations.length >> 1]
        this.durations = []
        this.elapsed = 0

        // The last step down didn't make frames any faster, so pixels aren't what takes the
        // time: get the sharp picture back and leave it alone for a while
        if(this.before && median > this.before.median * 0.93)
        {
            this.steadyUntil = now + 30
            this.set(this.before.ratio)
            this.before = null
            return
        }
        this.before = null

        if(now > this.tooSlowUntil)
            this.tooSlow = Infinity

        // Under 45 fps
        if(median > 1 / 45)
        {
            if(now < this.steadyUntil || this.ratio <= this.min)
                return

            this.before = { median, ratio: this.ratio }
            this.tooSlow = this.ratio
            this.tooSlowUntil = now + 20
            this.set(Math.max(this.min, this.ratio - (median > 1 / 30 ? 0.2 : 0.12)))
        }
        // Over 55 fps
        else if(median < 1 / 55)
            this.set(Math.min(this.game.viewport.pixelRatio, this.ratio + 0.05, this.tooSlow - 0.04))
    }

    set(ratio)
    {
        if(Math.abs(ratio - this.ratio) < 0.01 || ratio < this.min)
            return

        this.ratio = ratio
        this.game.rendering.resize()
    }
}
