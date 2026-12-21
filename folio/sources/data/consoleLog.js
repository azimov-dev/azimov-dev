import * as THREE from 'three/webgpu'

const text = `
 █████╗ ███████╗██╗███╗   ███╗ ██████╗ ██╗   ██╗
██╔══██╗╚══███╔╝██║████╗ ████║██╔═══██╗██║   ██║
███████║  ███╔╝ ██║██╔████╔██║██║   ██║██║   ██║
██╔══██║ ███╔╝  ██║██║╚██╔╝██║██║   ██║╚██╗ ██╔╝
██║  ██║███████╗██║██║ ╚═╝ ██║╚██████╔╝ ╚████╔╝ 
╚═╝  ╚═╝╚══════╝╚═╝╚═╝     ╚═╝ ╚═════╝   ╚═══╝  

╔═ Intro ═══════════════╗
║ Thank you for visiting my portfolio, you sneaky developer!
║ If you are curious about the stack and how this project was built, here’s everything you need to know.
╚═══════════════════════╝

╔═ Socials ═══════════════╗
║ Mail           ⇒ azimovabdugaffor17@gmail.com
║ Telegram       ⇒ https://t.me/azimov_7
║ GitHub         ⇒ https://github.com/azimov-dev
║ LinkedIn       ⇒ https://www.linkedin.com/in/azimov-dev/
║ Instagram      ⇒ https://instagram.com/_azymv
╚═══════════════════════╝

╔═ Debug ═══════════════╗
║ You can access the debug mode by adding #debug at the end of the URL and reloading.
║ Press [V] to toggle the free camera.
╚═══════════════════════╝

╔═ Three.js ════════════╗
║ Three.js is the library I’m using to render this 3D world (release: ${THREE.REVISION})
║ https://threejs.org/
║ It was created by mr.doob (https://x.com/mrdoob, https://github.com/mrdoob),
║ followed by hundreds of awesome developers,
║ one of which being Sunag (https://x.com/sea3dformat, https://github.com/sunag) who added TSL,
║ enabling the use of both WebGL and WebGPU, making this portfolio possible.
╚═══════════════════════╝

╔═ Bruno Simon ═════════╗
║ This world is built on the portfolio of Bruno Simon, who designed it and shares it as open source.
║ The world, the effects and most of the code are Bruno’s work.
║ https://bruno-simon.com/
╚═══════════════════════╝

╔═ Porsche 911 ═════════╗
║ "Porsche 911 (930) Turbo 1975" by Lexyc16, CC BY 4.0, simplified and recolored
║ https://sketchfab.com/3d-models/porsche-911-930-turbo-1975-de1ffd344c41481892511f7fd332c136
╚═══════════════════════╝

╔═ Source code ═════════╗
║ The original code is available on GitHub under MIT license.
║ https://github.com/brunosimon/folio-2025
║ And this version is here:
║ https://github.com/azimov-dev/azimov-dev
╚═══════════════════════╝

╔═ Musics ══════════════╗
║ The music you hear was made for Bruno’s portfolio by the awesome Kounine (Linktree).
║ https://linktr.ee/Kounine
║ They are now under CC0 license, meaning you can do whatever you want with them!
║ Download them here.
║ https://github.com/brunosimon/folio-2025/tree/main/static/sounds/musics
╚═══════════════════════╝

╔═ Some more links ═════╗
║ Rapier (Physics library)  ⇒ https://rapier.rs/
║ Howler.js (Audio library) ⇒ https://howlerjs.com/
║ Amatic SC (Fonts)         ⇒ https://fonts.google.com/specimen/Amatic+SC
║ Nunito (Fonts).           ⇒ https://fonts.google.com/specimen/Nunito?query=Nunito
╚═══════════════════════╝
`
let finalText = ''
let finalStyles = []
const stylesSet = {
    letter: 'color: #ffffff; font: 400 1em monospace;',
    pipe: 'color: #D66FFF; font: 400 1em monospace;',
}
let currentStyle = null
for(let i = 0; i < text.length; i++)
{
    const char = text[i]

    const style = char.match(/[╔║═╗╚╝╔╝]/) ? 'pipe' : 'letter'
    if(style !== currentStyle)
    {
        currentStyle = style
        finalText += '%c'

        finalStyles.push(stylesSet[currentStyle])
    }
    finalText += char
}

export default [finalText, ...finalStyles]