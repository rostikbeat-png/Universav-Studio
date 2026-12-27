// Local builds live one level below the existing database and Windows VST environment.
const root = new URL('../', import.meta.url);
export const dataRoot = root.pathname.endsWith('/.server-build/') ? new URL('../', root) : root;
