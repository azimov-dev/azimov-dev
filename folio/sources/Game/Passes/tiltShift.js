import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js'
import { mix, uniform, uv } from 'three/tsl'

/**
 * Same look as cheapDOF (blur growing toward the top and the bottom of the screen) for slow
 * devices: one small blurred copy of the image mixed in, instead of 25 samples per pixel.
 */
export const tiltShift = (textureNode) =>
{
    const start = uniform(0.2)
    const end = uniform(0.5)
    const strength = uv().y.sub(0.5).abs().smoothstep(start, end)
    const blurred = gaussianBlur(textureNode, null, 2, { resolutionScale: 0.25 })

    const output = mix(textureNode, blurred, strength)
    output.start = start
    output.end = end

    return output
}
