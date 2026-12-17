const $ = id => document.getElementById(id);
const homeView = $('homeView');
const labView = $('labView');
const sceneHost = $('scene');

let THREE = null;
let threeReady = null;

function loadThree() {
  if (window.THREE) {
    THREE = window.THREE;
    return Promise.resolve(THREE);
  }
  if (threeReady) return threeReady;

  const sources = [
    'https://' + 'cloudflare.com' + '/ajax/libs/three.js/r128/three.min.js',
    'https://' + 'cdn.jsdelivr.net' + '/npm/three@0.128.0/build/three.min.js',
    'https://' + 'unpkg.com' + '/three@0.128.0/build/three.min.js'
  ];

  threeReady = new Promise((resolve, reject) => {
    let idx = 0;
    function tryNext() {
      if (idx >= sources.length) {
        threeReady = null;
        reject(new Error('All CDNs failed'));
        return;
      }
      const s = document.createElement('script');
      s.src = sources[idx++];
      s.onload = () => {
        if (window.THREE) {
          THREE = window.THREE;
          resolve(THREE);
        } else {
          tryNext();
        }
      };
      s.onerror = tryNext;
      document.head.appendChild(s);
    }
    tryNext();
  });

  return threeReady;
}

let current = 'pendulum';
let renderer, scene, camera, objectGroup, animationId;
let running = false;
let elapsed = 0;
let lastTime = 0;
let angle = 0;
let graphData = [];

const G = 9.81;
const fmt = (n, d = 2) => Number(n).toFixed(d).replace('.', ',');

function showHome() {
  stop();
  labView.classList.remove('active');
  homeView.classList.add('active');
}

async function showLab(type) {
  current = type;
  homeView.classList.remove('active');
  labView.classList.add('active');
  configureLab();
  updateMetrics();
  drawGraph();
  window.scrollTo({ top: 0, behavior: 'smooth' });

  try {
    await loadThree();
    initThree();
    updateModel();
  } catch (e) {
    sceneHost.innerHTML = '<div class="scene-loading">Не удалось загрузить 3D-движок. Проверьте интернет-соединение.</div>';
  }
}

$('homeLink').addEventListener('click', e => {
  e.preventDefault();
  showHome();
});

$('backHome').addEventListener('click', showHome);

document.querySelectorAll('[data-open]').forEach(btn => {
  btn.addEventListener('click', () => showLab(btn.dataset.open));
});

function configureLab() {
  const isP = current === 'pendulum';
  $('labEyebrow').textContent = isP ? 'ЭКСПЕРИМЕНТ 01' : 'ЭКСПЕРИМЕНТ 02';
  $('labTitle').textContent = isP ? 'Математический маятник' : 'Наклонная плоскость';
  $('labSubtitle').textContent = isP
    ? 'Исследование периода малых колебаний'
    : 'Исследование движения тела по наклонной поверхности';
  $('pendulumControls').hidden = !isP;
  $('planeControls').hidden = isP;
  $('formulaTitle').textContent = isP ? 'Период малых колебаний' : 'Ускорение тела на плоскости';
  $('formula').textContent = isP ? 'T = 2π√(l / g)' : 'a = g(sin θ − μ cos θ)';
  $('formulaNote').textContent = isP
    ? 'В идеальной модели период не зависит от массы груза. Формула справедлива для малых углов.'
    : 'Без трения ускорение равно g · sin θ. При наличии трения учитывается коэффициент μ.';
  $('graphTitle').textContent = isP ? 'Угол отклонения' : 'Скорость тела';
  $('graphUnit').textContent = isP ? 'градусы' : 'м/с';
  $('simState').textContent = 'ГОТОВ К ЗАПУСКУ';
  resetRun();
}

function readParams() {
  return current === 'pendulum'
    ? {
        l: +$('length').value,
        m: +$('mass').value,
        a: (+$('angle').value * Math.PI) / 180
      }
    : {
        theta: (+$('incline').value * Math.PI) / 180,
        m: +$('planeMass').value,
        friction: $('friction').checked,
        mu: +$('mu').value
      };
}

function updateLabels() {
  $('lengthValue').textContent = fmt($('length').value, 1);
  $('massValue').textContent = fmt($('mass').value, 1);
  $('angleValue').textContent = $('angle').value;
  $('inclineValue').textContent = $('incline').value;
  $('planeMassValue').textContent = fmt($('planeMass').value, 1);
  $('muValue').textContent = fmt($('mu').value, 2);
  $('frictionRow').hidden = !$('friction').checked;
}

['length', 'mass', 'angle', 'incline', 'planeMass', 'mu', 'friction'].forEach(id => {
  $(id).addEventListener('input', () => {
    updateLabels();
    resetRun();
    $('simState').textContent = 'ГОТОВ К ЗАПУСКУ';
    updateModel();
    updateMetrics();
    drawGraph();
  });
});

$('resetParams').addEventListener('click', () => {
  Object.entries({
    length: 1,
    mass: 0.5,
    angle: 20,
    incline: 30,
    planeMass: 1,
    mu: 0.1
  }).forEach(([id, v]) => {
    $(id).value = v;
  });
  $('friction').checked = false;
  updateLabels();
  resetRun();
  $('simState').textContent = 'ГОТОВ К ЗАПУСКУ';
  updateModel();
  updateMetrics();
  drawGraph();
});

updateLabels();
loadThree();

function initThree() {
  if (!THREE) return;
  const w = sceneHost.clientWidth || 600;
  const h = sceneHost.clientHeight || 280;

  if (renderer) {
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    return;
  }

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf1f5f8);

  camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 100);
  camera.position.set(5.2, 4.0, 7.8);
  camera.lookAt(0, 1.35, 0);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  renderer.shadowMap.enabled = false;

  sceneHost.innerHTML = '';
  sceneHost.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x8999aa, 2));

  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(4, 7, 5);
  key.castShadow = false;
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xdbe8ff, 0.8);
  fill.position.set(-4, 3, -4);
  scene.add(fill);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f8, roughness: 1 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.04;
  floor.receiveShadow = false;
  scene.add(floor);

  objectGroup = new THREE.Group();
  scene.add(objectGroup);

  let dragging = false;
  let px = 0;
  let py = 0;

  renderer.domElement.addEventListener('pointerdown', e => {
    dragging = true;
    px = e.clientX;
    py = e.clientY;
    renderer.domElement.setPointerCapture(e.pointerId);
  });

  renderer.domElement.addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx = e.clientX - px;
    const dy = e.clientY - py;
    objectGroup.rotation.y += dx * 0.008;
    camera.position.y = Math.max(1.3, Math.min(7, camera.position.y + dy * 0.01));
    px = e.clientX;
    py = e.clientY;
  });

  renderer.domElement.addEventListener('pointerup', () => {
    dragging = false;
  });

  renderer.domElement.addEventListener(
    'wheel',
    e => {
      camera.position.multiplyScalar(e.deltaY > 0 ? 1.06 : 0.94);
      camera.position.clampLength(4, 12);
    },
    { passive: true }
  );

  animate();

  window.addEventListener('resize', () => {
    if (!renderer) return;
    const nw = sceneHost.clientWidth;
    const nh = sceneHost.clientHeight;
    if (nw && nh) {
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    }
    drawGraph();
  });
}

function material(color, roughness = 0.55) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.05 });
}

function clearGroup() {
  if (!objectGroup) return;
  while (objectGroup.children.length) {
    const c = objectGroup.children[0];
    objectGroup.remove(c);
    c.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
        else o.material.dispose();
      }
    });
  }
}

function addMesh(geo, mat, x, y, z, parent = objectGroup) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = false;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

let pivotGroup;
let planeBlock;
let planeState = {};

function updateModel() {
  if (!renderer || !THREE) return;
  clearGroup();
  const p = readParams();

  if (current === 'pendulum') {
    const pivotY = 2.86;
    addMesh(new THREE.BoxGeometry(1.25, 0.14, 0.42), material(0x536273), 0, 3.05, 0);
    addMesh(new THREE.BoxGeometry(0.14, 0.28, 0.14), material(0x8292a2), 0, pivotY, 0);

    pivotGroup = new THREE.Group();
    pivotGroup.position.set(0, pivotY, 0);
    objectGroup.add(pivotGroup);

    const length = p.l * 1.45;
    addMesh(new THREE.CylinderGeometry(0.018, 0.018, length, 12), material(0x647486), 0, -length / 2, 0, pivotGroup);
    addMesh(
      new THREE.SphereGeometry(0.19 + p.m * 0.025, 32, 24),
      new THREE.MeshStandardMaterial({ color: 0x3477eb, metalness: 0.12, roughness: 0.3 }),
      0,
      -length,
      0,
      pivotGroup
    );

    const ring = addMesh(new THREE.TorusGeometry(0.23, 0.012, 8, 48), material(0xa6b7c8), 0, 0.015, 0);
    ring.rotation.x = Math.PI / 2;

    setPendulumAngle(p.a);
  } else {
    const theta = p.theta;
    const len = 3.8;
    const thick = 0.14;
    const blockSize = 0.46;

    const halfL = len / 2;
    const halfT = thick / 2;
    const centerX = 0;
    const centerY = halfL * Math.sin(theta) + halfT * Math.cos(theta);

    const planeBase = addMesh(new THREE.BoxGeometry(len, thick, 0.95), material(0xc5d1dc), centerX, centerY, 0);
    planeBase.rotation.z = theta;

    const supportX = (halfL - 0.25) * Math.cos(theta);
    const bottomEdgeY = centerY + (halfL - 0.25) * Math.sin(theta) - halfT / Math.cos(theta);
    if (bottomEdgeY > 0.02) {
      addMesh(new THREE.BoxGeometry(0.22, bottomEdgeY, 0.78), material(0x8c9baa), supportX, bottomEdgeY / 2, 0);
    }

    const leftX = -halfL * Math.cos(theta);
    addMesh(new THREE.BoxGeometry(0.22, 0.14, 0.85), material(0x8c9baa), leftX, 0.07, 0);

    const startS = halfL - 0.45;
    const maxTravel = len - 0.9;
    const normalOffset = halfT + blockSize / 2;

    planeState = { theta, centerX, centerY, startS, maxTravel, normalOffset };

    planeBlock = addMesh(
      new THREE.BoxGeometry(blockSize, blockSize, blockSize),
      new THREE.MeshStandardMaterial({ color: 0x3477eb, roughness: 0.3 }),
      0,
      0,
      0
    );
    planeBlock.rotation.z = theta;
    setBlockDistance(0);
  }

  renderer.render(scene, camera);
}

function setPendulumAngle(a) {
  if (!pivotGroup) return;
  pivotGroup.rotation.z = a;
}

function setBlockDistance(d) {
  if (!planeBlock || !planeState.theta) return;
  const { theta, centerX, centerY, startS, normalOffset } = planeState;
  const s = startS - d;
  const x = centerX + s * Math.cos(theta) - normalOffset * Math.sin(theta);
  const y = centerY + s * Math.sin(theta) + normalOffset * Math.cos(theta);
  planeBlock.position.set(x, y, 0);
}

function animate(t = 0) {
  animationId = requestAnimationFrame(animate);
  if (running) {
    const dt = Math.min((t - lastTime) / 1000, 0.04);
    elapsed += dt;

    if (current === 'pendulum') {
      const p = readParams();
      const omega = Math.sqrt(G / p.l);
      angle = p.a * Math.cos(omega * elapsed);
      setPendulumAngle(angle);
      graphData.push({ t: elapsed, v: (angle * 180) / Math.PI });
    } else {
      const p = readParams();
      const acc = G * (Math.sin(p.theta) - (p.friction ? p.mu * Math.cos(p.theta) : 0));
      const v = Math.max(0, acc * elapsed);
      if (planeBlock) {
        const d = Math.min(planeState.maxTravel || 2.8, 0.5 * acc * elapsed * elapsed);
        setBlockDistance(d);
      }
      graphData.push({ t: elapsed, v });
    }

    if (graphData.length > 180) graphData.shift();

    if (elapsed > 12) {
      running = false;
      $('runButton').disabled = false;
      $('stopButton').disabled = true;
      $('simState').textContent = 'ОПЫТ ЗАВЕРШЁН';
    }

    if (Math.floor(elapsed * 5) !== Math.floor((elapsed - dt) * 5)) {
      updateMetrics();
      drawGraph();
    }
  }
  lastTime = t;
  if (renderer) renderer.render(scene, camera);
}

function resetRun() {
  running = false;
  elapsed = 0;
  angle = 0;
  graphData = [];
  $('runButton').disabled = false;
  $('stopButton').disabled = true;
}

function stop() {
  running = false;
  $('runButton').disabled = false;
  $('stopButton').disabled = true;
  if ($('simState')) $('simState').textContent = 'ПАУЗА';
}

$('runButton').addEventListener('click', () => {
  if (current === 'plane' && readParams().friction) {
    const p = readParams();
    if (G * (Math.sin(p.theta) - p.mu * Math.cos(p.theta)) <= 0) {
      $('simState').textContent = 'НЕТ ДВИЖЕНИЯ';
      return;
    }
  }
  if (elapsed >= 12) {
    resetRun();
    updateModel();
  }
  running = true;
  lastTime = performance.now();
  $('runButton').disabled = true;
  $('stopButton').disabled = false;
  $('simState').textContent = 'ЭКСПЕРИМЕНТ ИДЁТ';
});

$('stopButton').addEventListener('click', () => {
  stop();
  $('simState').textContent = 'ПАУЗА';
});

$('resetCamera').addEventListener('click', () => {
  if (objectGroup) objectGroup.rotation.set(0, 0, 0);
  if (camera) {
    camera.position.set(5.2, 4.0, 7.8);
    camera.lookAt(0, 1.35, 0);
  }
});

function updateMetrics() {
  const p = readParams();
  let metrics;
  if (current === 'pendulum') {
    const T = 2 * Math.PI * Math.sqrt(p.l / G);
    metrics = [
      ['Период T', fmt(T, 2), 'с'],
      ['Частота ν', fmt(1 / T, 2), 'Гц'],
      ['Масса груза', fmt(p.m, 1), 'кг']
    ];
  } else {
    const a = G * (Math.sin(p.theta) - (p.friction ? p.mu * Math.cos(p.theta) : 0));
    metrics = [
      ['Ускорение a', fmt(Math.max(0, a), 2), 'м/с²'],
      ['Угол наклона', fmt((p.theta * 180) / Math.PI, 0), '°'],
      ['Масса тела', fmt(p.m, 1), 'кг']
    ];
  }
  $('results').innerHTML = metrics
    .map(m => `<div class="metric"><span>${m[0]}</span><strong>${m[1]}</strong><small>${m[2]}</small></div>`)
    .join('');
}

function drawGraph() {
  const c = $('graph');
  if (!c) return;
  const ctx = c.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const w = c.clientWidth || 300;
  const h = 150;

  c.width = w * dpr;
  c.height = h * dpr;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const pad = { l: 31, r: 8, t: 8, b: 22 };
  const gw = w - pad.l - pad.r;
  const gh = h - pad.t - pad.b;

  ctx.strokeStyle = '#e8edf2';
  ctx.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    const y = pad.t + (i * gh) / 4;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(w - pad.r, y);
    ctx.stroke();
  }

  ctx.fillStyle = '#8c98a3';
  ctx.font = '10px sans-serif';
  ctx.fillText('0', 8, h - 13);
  ctx.fillText('Время, с', w - 57, h - 5);

  const data = graphData.length
    ? graphData
    : Array.from({ length: 40 }, (_, i) => {
        const t = i / 5;
        const p = readParams();
        return {
          t,
          v:
            current === 'pendulum'
              ? ((p.a * 180) / Math.PI) * Math.cos(Math.sqrt(G / p.l) * t)
              : Math.max(0, G * (Math.sin(p.theta) - (p.friction ? p.mu * Math.cos(p.theta) : 0)) * t)
        };
      });

  const maxT = Math.max(8, data[data.length - 1].t, 1);
  const vals = data.map(d => d.v);
  const maxV = current === 'pendulum' ? Math.max(40, ...vals.map(Math.abs)) : Math.max(2, ...vals);

  ctx.strokeStyle = '#2768e8';
  ctx.lineWidth = 2.2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  data.forEach((d, i) => {
    const x = pad.l + (d.t / maxT) * gw;
    const y = pad.t + gh / 2 - (d.v / maxV) * (gh / 2 * 0.88);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

window.addEventListener('load', () => {
  updateLabels();
});


