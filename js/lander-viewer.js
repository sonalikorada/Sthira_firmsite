/* ==========================================================================
   lander-viewer.js — Interactive Three.js GLB/GLTF Lunar Lander Viewer

   Features:
   - Loads assets/models/lunar-lander.glb via GLTFLoader
   - Honest missing-model placeholder (never fakes a loaded model)
   - Allows previewing a local .glb / .gltf file via file picker
   - OrbitControls: rotate, zoom, pan, touch gestures
   - Camera presets: Front, Side, Top, Perspective, Reset
   - Auto-rotation toggle, Wireframe toggle, Fullscreen toggle
   - Dynamically inspects REAL imported scene graph nodes / meshes only
   - Highlights selected mesh & focuses camera gently when inspected
   ========================================================================== */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MODEL_PATH = 'assets/models/lunar-lander.glb';

// Optional semantic keyword map to add helpful engineering context ONLY when a
// matching node name actually exists in the imported GLB/GLTF file.
const SUBSYSTEM_HINTS = [
  { match: /leg|strut|gear/i, note: 'Landing gear assembly detected in model hierarchy.' },
  { match: /foot|pad/i, note: 'Footpad contact element detected in model hierarchy.' },
  { match: /engine|nozzle|thruster|propulsion|bell/i, note: 'Propulsion / engine component detected in model hierarchy.' },
  { match: /payload|deck|cargo/i, note: 'Payload compartment detected in model hierarchy.' },
  { match: /sensor|lidar|camera|radar|antenna|imu/i, note: 'Sensor / avionics component detected in model hierarchy.' },
  { match: /frame|truss|chassis|structure/i, note: 'Primary structural frame detected in model hierarchy.' },
  { match: /body|bus|tank|core|stage/i, note: 'Main spacecraft body / tank assembly detected in model hierarchy.' }
];

function initViewer(root) {
  const stage = root.querySelector('[data-viewer-stage]');
  const canvas = root.querySelector('[data-viewer-canvas]');
  const overlay = root.querySelector('[data-viewer-overlay]');
  const overlayKicker = root.querySelector('[data-overlay-kicker]');
  const overlayTitle = root.querySelector('[data-overlay-title]');
  const overlayText = root.querySelector('[data-overlay-text]');
  const statusDot = root.querySelector('[data-status-dot]');
  const statusText = root.querySelector('[data-status-text]');
  const metaSource = root.querySelector('[data-meta-source]');
  const metaMeshes = root.querySelector('[data-meta-meshes]');
  const metaVerts = root.querySelector('[data-meta-verts]');
  const componentList = root.querySelector('[data-component-list]');
  const componentDetail = root.querySelector('[data-component-detail]');
  const fileInput = root.querySelector('[data-model-file]');
  const retryBtn = root.querySelector('[data-action="retry"]');

  if (!stage || !canvas) return;

  // Renderer
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch (err) {
    setOverlay(
      'WebGL Unavailable',
      '3D visualization could not start',
      'Your browser or device does not appear to support WebGL. Try enabling hardware acceleration or using a modern desktop browser.'
    );
    setStatus('err', 'WebGL error');
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // Scene & Neutral Engineering Background
  const scene = new THREE.Scene();

  // Camera
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 500);
  camera.position.set(4.6, 3.1, 5.2);

  // OrbitControls (supports mouse & touch gestures)
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = true;
  controls.minDistance = 0.8;
  controls.maxDistance = 40;
  controls.maxPolarAngle = Math.PI * 0.96;
  controls.target.set(0, 1.0, 0);

  // Subtle Reference Grid & Coordinate Axes
  const grid = new THREE.GridHelper(12, 24, 0x3b424c, 0x1e232a);
  grid.position.y = 0;
  scene.add(grid);

  const axes = new THREE.AxesHelper(1.2);
  axes.position.set(-5.8, 0.01, -5.8);
  scene.add(axes);

  // Realistic Three-Point Aerospace Lighting Rig
  const hemiLight = new THREE.HemisphereLight(0xdce3ec, 0x1a1e24, 0.75);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff6e8, 2.2);
  keyLight.position.set(7, 10, 6);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xc2cad6, 0.85);
  rimLight.position.set(-6, 4, -7);
  scene.add(rimLight);

  // Ground Shadow Receiver Plane
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    new THREE.ShadowMaterial({ opacity: 0.3 })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.receiveShadow = true;
  scene.add(shadowPlane);

  // State
  let activeModel = null;
  let modelRadius = 2.6;
  let modelCenter = new THREE.Vector3(0, 1.0, 0);
  let wireframeEnabled = false;
  let autoRotate = false;
  let selectedMesh = null;
  const originalEmissives = new Map();
  let animTargetPos = null;
  let animTargetLook = null;

  function setStatus(level, label) {
    if (statusDot) {
      statusDot.className = 'status-dot';
      if (level === 'ok') statusDot.classList.add('status-dot--ok');
      if (level === 'warn') statusDot.classList.add('status-dot--warn');
      if (level === 'err') statusDot.classList.add('status-dot--err');
    }
    if (statusText) statusText.textContent = label;
  }

  function setOverlay(kicker, title, text) {
    if (!overlay) return;
    if (overlayKicker) overlayKicker.textContent = kicker;
    if (overlayTitle) overlayTitle.textContent = title;
    if (overlayText) overlayText.textContent = text;
    overlay.classList.remove('is-hidden');
  }

  function hideOverlay() {
    if (overlay) overlay.classList.add('is-hidden');
  }

  function updateSize() {
    const w = stage.clientWidth || 640;
    const h = stage.clientHeight || 480;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function setCameraView(preset) {
    const d = Math.max(2.6, modelRadius * 2.55);
    const c = modelCenter.clone();
    animTargetLook = c.clone();

    switch (preset) {
      case 'front':
        animTargetPos = new THREE.Vector3(c.x, c.y, c.z + d);
        break;
      case 'side':
        animTargetPos = new THREE.Vector3(c.x + d, c.y, c.z);
        break;
      case 'top':
        animTargetPos = new THREE.Vector3(c.x, c.y + d * 1.15, c.z + 0.01);
        break;
      case 'perspective':
      case 'reset':
      default:
        animTargetPos = new THREE.Vector3(c.x + d * 0.72, c.y + d * 0.45, c.z + d * 0.82);
        break;
    }
  }

  function clearHighlight() {
    if (selectedMesh && originalEmissives.has(selectedMesh.uuid)) {
      const mat = selectedMesh.material;
      if (mat && mat.emissive) {
        mat.emissive.copy(originalEmissives.get(selectedMesh.uuid));
      }
    }
    selectedMesh = null;
    root.querySelectorAll('.component-item').forEach((btn) => btn.classList.remove('is-selected'));
  }

  function highlightMesh(mesh, buttonEl) {
    clearHighlight();
    selectedMesh = mesh;
    if (buttonEl) buttonEl.classList.add('is-selected');

    if (mesh.material && mesh.material.emissive) {
      if (!originalEmissives.has(mesh.uuid)) {
        originalEmissives.set(mesh.uuid, mesh.material.emissive.clone());
      }
      mesh.material.emissive.setHex(0x6b4e1e);
    }

    const box = new THREE.Box3().setFromObject(mesh);
    const size = new THREE.Vector3();
    box.getSize(size);
    const hint = SUBSYSTEM_HINTS.find((h) => h.match.test(mesh.name));

    if (componentDetail) {
      const safeName = mesh.name || 'Unnamed Mesh';
      componentDetail.innerHTML = '';
      const strong = document.createElement('strong');
      strong.textContent = safeName;
      const info = document.createElement('p');
      info.textContent = hint
        ? `${hint.note} Bounding box: ${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)} units.`
        : `Imported mesh node. Bounding box: ${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)} units.`;
      componentDetail.appendChild(strong);
      componentDetail.appendChild(info);
    }
  }

  function populateInspector(model) {
    if (!componentList) return;
    componentList.innerHTML = '';

    const meshes = [];
    let totalVertices = 0;

    model.traverse((child) => {
      if (child.isMesh) {
        meshes.push(child);
        const posAttr = child.geometry && child.geometry.attributes && child.geometry.attributes.position;
        if (posAttr) totalVertices += posAttr.count;
      }
    });

    if (metaMeshes) metaMeshes.textContent = String(meshes.length);
    if (metaVerts) metaVerts.textContent = totalVertices.toLocaleString();

    if (!meshes.length) {
      const empty = document.createElement('div');
      empty.className = 'component-empty';
      empty.textContent = 'No named meshes found in the loaded model.';
      componentList.appendChild(empty);
      return;
    }

    // Only list actual imported meshes from the GLB/GLTF scene graph
    meshes.forEach((mesh, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'component-item';

      const nameSpan = document.createElement('span');
      const rawName = mesh.name && mesh.name.trim() ? mesh.name.trim() : `Mesh_${index + 1}`;
      nameSpan.textContent = rawName.replace(/_/g, ' ');

      const tagSpan = document.createElement('span');
      tagSpan.className = 'component-item__tag';
      tagSpan.textContent = String(index + 1).padStart(2, '0');

      btn.appendChild(nameSpan);
      btn.appendChild(tagSpan);
      btn.addEventListener('click', () => highlightMesh(mesh, btn));
      componentList.appendChild(btn);
    });
  }

  function applyWireframe(model, enabled) {
    if (!model) return;
    model.traverse((child) => {
      if (child.isMesh && child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((m) => {
          m.wireframe = enabled;
        });
      }
    });
  }

  function mountModel(gltf, sourceLabel) {
    if (activeModel) {
      scene.remove(activeModel);
      activeModel = null;
      originalEmissives.clear();
      selectedMesh = null;
    }

    const model = gltf.scene;
    model.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        if (child.material && !Array.isArray(child.material)) {
          // Clone material so highlighting one mesh never tints sibling meshes
          child.material = child.material.clone();
        }
      }
    });

    // Normalize scale & center footpads cleanly onto Y = 0 reference grid
    const rawBox = new THREE.Box3().setFromObject(model);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);
    const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
    const scale = 3.2 / maxDim;
    model.scale.setScalar(scale);

    const scaledBox = new THREE.Box3().setFromObject(model);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);

    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= scaledBox.min.y;

    scene.add(model);
    activeModel = model;

    const finalBox = new THREE.Box3().setFromObject(model);
    finalBox.getCenter(modelCenter);
    const sphere = new THREE.Sphere();
    finalBox.getBoundingSphere(sphere);
    modelRadius = Math.max(sphere.radius, 1.2);

    applyWireframe(activeModel, wireframeEnabled);
    populateInspector(activeModel);

    if (metaSource) metaSource.textContent = sourceLabel;
    if (componentDetail) {
      componentDetail.innerHTML = '<strong>Model Ready</strong><p>Select any mesh above to inspect its bounding dimensions.</p>';
    }

    hideOverlay();
    setStatus('ok', 'Model loaded');
    setCameraView('perspective');
  }

  const loader = new GLTFLoader();

  function loadDefaultModel() {
    setStatus('warn', 'Loading GLB...');
    setOverlay(
      'Loading Asset',
      'Attempting to load lunar-lander.glb',
      'Reading scene hierarchy and materials from the repository model path.'
    );

    loader.load(
      MODEL_PATH,
      (gltf) => mountModel(gltf, 'lunar-lander.glb'),
      undefined,
      () => {
        // Honest placeholder when assets/models/lunar-lander.glb is unavailable
        if (metaSource) metaSource.textContent = 'Not loaded';
        if (metaMeshes) metaMeshes.textContent = '—';
        if (metaVerts) metaVerts.textContent = '—';
        if (componentList) {
          componentList.innerHTML =
            '<div class="component-empty">No model imported. Component labels appear automatically once a real .glb or .gltf file is loaded.</div>';
        }
        setStatus('warn', 'Model missing');
        setOverlay(
          'Model Placeholder — Not Loaded',
          'No lunar-lander.glb found yet',
          'Place your exported binary glTF file at the path below to inspect the spacecraft in 3D, or load a local .glb / .gltf file temporarily from your computer.'
        );
      }
    );
  }

  // Toolbar Actions
  root.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setCameraView(btn.dataset.view);
    });
  });

  const btnAutoRotate = root.querySelector('[data-action="autorotate"]');
  if (btnAutoRotate) {
    btnAutoRotate.addEventListener('click', () => {
      autoRotate = !autoRotate;
      controls.autoRotate = autoRotate;
      controls.autoRotateSpeed = 1.2;
      btnAutoRotate.classList.toggle('is-active', autoRotate);
      btnAutoRotate.setAttribute('aria-pressed', String(autoRotate));
    });
  }

  const btnWireframe = root.querySelector('[data-action="wireframe"]');
  if (btnWireframe) {
    btnWireframe.addEventListener('click', () => {
      wireframeEnabled = !wireframeEnabled;
      applyWireframe(activeModel, wireframeEnabled);
      btnWireframe.classList.toggle('is-active', wireframeEnabled);
      btnWireframe.setAttribute('aria-pressed', String(wireframeEnabled));
    });
  }

  const btnFullscreen = root.querySelector('[data-action="fullscreen"]');
  if (btnFullscreen) {
    btnFullscreen.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        root.requestFullscreen && root.requestFullscreen();
      } else {
        document.exitFullscreen && document.exitFullscreen();
      }
    });
  }

  if (retryBtn) {
    retryBtn.addEventListener('click', loadDefaultModel);
  }

  if (fileInput) {
    fileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const objectUrl = URL.createObjectURL(file);
      setStatus('warn', 'Parsing local file...');
      loader.load(
        objectUrl,
        (gltf) => {
          mountModel(gltf, file.name);
          URL.revokeObjectURL(objectUrl);
        },
        undefined,
        () => {
          URL.revokeObjectURL(objectUrl);
          setStatus('err', 'Load failed');
          setOverlay(
            'Import Error',
            'Could not parse model file',
            `The file "${file.name}" could not be loaded as a valid GLB or GLTF 2.0 asset. Export using glTF 2.0 (.glb embedded) and try again.`
          );
        }
      );
    });
  }

  // Cancel smooth camera lerp if user interacts directly
  controls.addEventListener('start', () => {
    animTargetPos = null;
    animTargetLook = null;
  });

  window.addEventListener('resize', updateSize);
  document.addEventListener('fullscreenchange', updateSize);

  // Render Loop
  function animate() {
    requestAnimationFrame(animate);
    if (animTargetPos && animTargetLook) {
      camera.position.lerp(animTargetPos, 0.09);
      controls.target.lerp(animTargetLook, 0.09);
      if (camera.position.distanceTo(animTargetPos) < 0.02) {
        camera.position.copy(animTargetPos);
        controls.target.copy(animTargetLook);
        animTargetPos = null;
        animTargetLook = null;
      }
    }
    controls.update();
    renderer.render(scene, camera);
  }

  updateSize();
  animate();
  loadDefaultModel();
}

document.querySelectorAll('[data-lander-viewer]').forEach(initViewer);
