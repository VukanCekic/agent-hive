import { join } from './sdf.mjs'; const [,, out, ...n] = process.argv; for (const k of n) console.log(join(k, `${out}/${k}.bin`));
