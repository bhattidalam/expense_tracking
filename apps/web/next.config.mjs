import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

export default function config(phase) {
  const dev = phase === PHASE_DEVELOPMENT_SERVER;
  return {
    // Production is static files. In development, `*.dev.js` also provides the API route.
    ...(dev ? {} : { output: 'export' }),
    pageExtensions: dev ? ['dev.js', 'jsx', 'js'] : ['jsx', 'js'],
  };
}
