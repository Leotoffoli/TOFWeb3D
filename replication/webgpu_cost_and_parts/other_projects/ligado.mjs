// Loaded nodes that a binary design does not join to a support. Usage: node ligado.mjs <dir> <name> X Y Z
import { f32 } from '../../verification/lib.mjs'; import { binaryDesign, checkDesign } from '../../../site/src-app/src/voxel.js'; import { linha, deX } from './casos.mjs';
const [dir, name, ...g] = process.argv.slice(2), G = g.map(Number), prob = linha(...G, .3); console.log(name, JSON.stringify(checkDesign(prob, binaryDesign(prob, deX(prob, f32(`${dir}/${name}.f32`), G))))); process.exit(0);
