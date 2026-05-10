export function encodeHash(modelId, quantKey) {
  return `#${modelId}?q=${quantKey}`;
}

export function decodeHash() {
  const hash = window.location.hash.slice(1); // remove leading #
  if (!hash) return null;
  const qIndex = hash.indexOf('?q=');
  if (qIndex === -1) {
    return { modelId: hash, quantKey: null };
  }
  return {
    modelId: hash.slice(0, qIndex),
    quantKey: hash.slice(qIndex + 3),
  };
}

export function updateHash(modelId, quantKey) {
  history.replaceState(null, '', encodeHash(modelId, quantKey));
}

export function clearHash() {
  history.replaceState(null, '', window.location.pathname);
}
