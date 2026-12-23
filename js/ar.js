// WebXR: put the plant on a real floor at its real size (Android Chrome with ARCore).
import * as T from '../vendor/three.js';
import { buildPlant, lights, makeRenderer, dispose } from './plant3d.js';

export const arSupported = async () => { try { return !!(await navigator.xr?.isSessionSupported('immersive-ar')); } catch { return false; } };

export async function startAR({ spec, level, overlay, onState, onEnd }) {
  const session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay', 'light-estimation'], domOverlay: { root: overlay } });
  const r = makeRenderer(document.createElement('canvas')); r.xr.enabled = true; r.xr.setReferenceSpaceType('local');
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(); lights(scene, .85);
  const ring = new T.Mesh(new T.RingGeometry(.075, .09, 40), new T.MeshBasicMaterial({ color: '#8fe39b', transparent: true, opacity: .9 })); ring.geometry.rotateX(-Math.PI / 2); ring.matrixAutoUpdate = false; ring.visible = false; scene.add(ring);
  const plant = buildPlant(spec, level); plant.visible = false; scene.add(plant);
  const shade = new T.Mesh(new T.CircleGeometry(.4, 32), new T.ShadowMaterial({ opacity: .3 })); shade.rotation.x = -Math.PI / 2; shade.position.y = .001; shade.receiveShadow = true; plant.add(shade);
  await r.xr.setSession(session);
  const viewer = await session.requestReferenceSpace('viewer'), source = await session.requestHitTestSource({ space: viewer });
  let ready = false;
  const place = () => { if (!ring.visible) return; plant.position.setFromMatrixPosition(ring.matrix); plant.rotation.y = Math.random() * 6; plant.visible = true; onState('placed'); };
  session.addEventListener('select', place);
  overlay.addEventListener('beforexrselect', e => { if (e.target.closest('button,input')) e.preventDefault(); });
  session.addEventListener('end', () => { r.setAnimationLoop(null); source.cancel?.(); dispose(scene); r.dispose(); onEnd(); });
  r.setAnimationLoop((_, f) => {
    if (!f) return; const hit = f.getHitTestResults(source)[0], pose = hit?.getPose(r.xr.getReferenceSpace());
    ring.visible = !!pose; if (pose) { ring.matrix.fromArray(pose.transform.matrix); if (!ready) { ready = true; onState('ready'); } }
    r.render(scene, cam);
  });
  return { end: () => session.end(), scale: s => plant.scale.setScalar(s) };
}
