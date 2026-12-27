/* Project serialization and fingerprinting off the browser main thread. */
const textEncoder = new TextEncoder();
self.onmessage = event => {
  const {id, project, history} = event.data || {};
  let json = '';
  let bytes = 0;
  let hash = 2166136261;
  try {
    json = JSON.stringify({project,history});
    const encoded = textEncoder.encode(json);
    bytes = encoded.byteLength;
    for (let i = 0; i < encoded.length; i++) {
      hash ^= encoded[i];
      hash = Math.imul(hash, 16777619);
    }
  } catch (error) {
    self.postMessage({id,error:String(error)});
    return;
  }
  self.postMessage({id,bytes,hash:hash>>>0,jsonLength:json.length});
};
