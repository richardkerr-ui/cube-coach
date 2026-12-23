importScripts('cube.js', 'fast.js');
onmessage = e => {
  try { postMessage({ id: e.data.id, steps: FastCube.solve(e.data.st) }); }
  catch (err) { postMessage({ id: e.data.id, error: String(err) }); }
};
