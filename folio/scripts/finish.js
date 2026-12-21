/**
 * Last step of the build:
 * - Removes from dist/ the source files that have a compressed version, never loaded
 * - Adds the previous version of the portfolio in dist/old/, opened by the time machine
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(root, 'dist')

const files = fs.readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => path.join(entry.parentPath, entry.name))
const all = new Set(files)

let saved = 0
for(const file of files)
{
    const base = file.slice(0, - path.extname(file).length)
    const isSource = {
        '.wav': all.has(`${base}.mp3`),
        '.png': all.has(`${base}.ktx`) || (file.includes(`${path.sep}ui${path.sep}`) && all.has(`${base}.webp`)),
        '.glb': all.has(`${base}-compressed.glb`),
    }[path.extname(file)]

    if(isSource)
    {
        saved += fs.statSync(file).size
        fs.rmSync(file)
    }
}
console.log(`Removed ${(saved / 1e6).toFixed(0)} MB of source files from dist/`)

for(const name of [ 'index.html', 'world', 'models', 'images', 'sounds' ])
    fs.cpSync(path.join(root, '..', name), path.join(dist, 'old', name), { recursive: true })
