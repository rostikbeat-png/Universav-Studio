import codec from './fflate.cjs';

// The bundled UMD library uses its CommonJS branch, leaving window untouched.
export const archiveCodec = { zipSync: codec.zipSync, unzipSync: codec.unzipSync };
