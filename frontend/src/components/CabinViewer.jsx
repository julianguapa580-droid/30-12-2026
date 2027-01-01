import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import { Box, ChevronLeft, ChevronRight, Grid2X2, RotateCcw, Rotate3D, Scan, Armchair, ArrowUpDown, Bath, Layers } from "lucide-react";
import { getBusLayout } from "../utils/busLayout";
import { buildDeckCabin, buildInteriorEnclosure, createCabinMaterials, createCabinTextures } from "../three/buildCabin";
import { makeLeatherBump, makeFabricBump, makePerforatedBump, makeUpholsteryColor } from "../three/proceduralTextures";
import "./CabinViewer.css";

const COLORS = { available: "#ffffff", selected: "#c8102e", occupied: "#748292", blocked: "#748292" };
RectAreaLightUniformsLib.init();

function makeLabel(number, status) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 80;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = COLORS[status];
  ctx.beginPath();
  ctx.roundRect(5, 5, 118, 70, 18);
  ctx.fill();
  ctx.strokeStyle = status === "available" ? "#254766" : COLORS[status];
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = status === "available" ? "#15314b" : "#ffffff";
  ctx.font = `bold ${Math.min(42, 155 / String(number).length)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(number).padStart(2, "0"), 64, 41);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export default function CabinViewer({ capacity = 60, seatNumbers = null, vipSeatCount = null, occupiedSeats = [], blockedSeats = [], selectedSeats = [], onToggleSeat }) {
  const layout = useMemo(() => getBusLayout(capacity, seatNumbers, vipSeatCount), [capacity, seatNumbers, vipSeatCount]);
  const [deckId, setDeckId] = useState("upper");
  const [mode, setMode] = useState(() => capacity > 80 ? "plan" : "3d");
  const [view, setView] = useState("inside");
  const [state, setState] = useState("loading");
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const toggleRef = useRef(onToggleSeat);
  toggleRef.current = onToggleSeat;
  const deck = layout.getDeck(deckId);
  const statuses = useMemo(() => {
    const result = {};
    for (const seat of layout.seats) result[seat.number] = "available";
    for (const n of selectedSeats) result[n] = "selected";
    for (const n of blockedSeats) result[n] = "blocked";
    for (const n of occupiedSeats) result[n] = "occupied";
    return result;
  }, [layout, selectedSeats, blockedSeats, occupiedSeats]);
  const statusRef = useRef(statuses);
  statusRef.current = statuses;

  useEffect(() => {
    if (mode !== "3d" || !mountRef.current || !deck) return;
    const container = mountRef.current;
    let renderer;
    let disposed = false;
    let cabin, enclosure, model, env, textures, materials;
    let currentView = "inside";
    const labels = new Map();
    const pickables = [];
    const labelTextures = new Set();
    const surfaceTextures = [];
    const roofArches = [];
    setState("loading");
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch {
      setState("error");
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.replaceChildren(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#e4e9ee");
    const deckRearZ = deck.id === "lower" ? layout.lowerRearZ : layout.rearZ;
    const cabinLength = 4 - deckRearZ;
    const camera = new THREE.PerspectiveCamera(38, 1, 0.05, Math.max(100, cabinLength * 8));
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    controls.minDistance = 1.25;
    controls.maxDistance = Math.max(32, cabinLength * 4);
    controls.maxPolarAngle = Math.PI / 2 - 0.015;
    controls.enablePan = true;
    const render = () => {
      if (disposed) return;
      camera.updateMatrixWorld();
      const pixelHeight = container.clientHeight || 480;
      const factor = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / pixelHeight;
      for (const sprite of labels.values()) {
        const depth = -sprite.position.clone().applyMatrix4(camera.matrixWorldInverse).z;
        sprite.visible = depth > 0.2;
        if (sprite.visible) sprite.scale.set(depth * factor * 27, depth * factor * 17, 1);
      }
      renderer.render(scene, camera);
    };
    const setCamera = (next) => {
      currentView = next;
      if (enclosure) enclosure.visible = next !== "overview";
      roofArches.forEach(arch => { arch.visible = next === "overview"; });
      controls.enableRotate = next === "overview";
      controls.enablePan = next === "overview";
      controls.maxPolarAngle = next === "overview" ? Math.PI / 2 - 0.015 : Math.PI - 0.01;
      camera.fov = next === "overview" ? 38 : 65;
      camera.updateProjectionMatrix();
      if (next === "inside") {
        camera.position.set(0.04, 1.47, 0.8);
        controls.target.set(0.04, 1.25, -3.5);
      } else if (next === "stairs") {
        if (deck.id === "lower") {
          camera.position.set(0, 1.5, 3.85);
          controls.target.set(0, 1.15, 2.05);
        } else {
          camera.position.set(-0.12, 1.5, layout.stairs.frontZ + 0.9);
          controls.target.set(0.58, -0.7, layout.stairs.centerZ);
        }
      } else {
        const target = new THREE.Vector3(0, 0.25, (deckRearZ + 3.95) / 2);
        const direction = new THREE.Vector3(0.85, 1.25, 1.05).normalize();
        const right = new THREE.Vector3(0, 1, 0).cross(direction).normalize();
        const up = direction.clone().cross(right).normalize();
        const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const tanH = tanV * camera.aspect;
        let distance = 0;
        for (const x of [-1.3, 1.3]) for (const y of [0, 2.1]) for (const z of [deckRearZ, 4]) {
          const offset = new THREE.Vector3(x, y, z).sub(target);
          distance = Math.max(distance, offset.dot(direction) + Math.max(Math.abs(offset.dot(right)) / tanH, Math.abs(offset.dot(up)) / tanV));
        }
        distance *= 1.12;
        controls.target.copy(target);
        camera.position.copy(target).addScaledVector(direction, distance);
      }
      controls.update();
      render();
    };
    sceneRef.current = { setCamera, updateLabels: () => {
      for (const [number, sprite] of labels) {
        const status = statusRef.current[number] || "available";
        if (sprite.userData.status === status) continue;
        const old = sprite.material.map;
        if (old) { old.dispose(); labelTextures.delete(old); }
        const map = makeLabel(number, status);
        labelTextures.add(map);
        sprite.material.map = map;
        sprite.material.needsUpdate = true;
        sprite.userData.status = status;
      }
      render();
    } };
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    env = pmrem.fromScene(room, 0.04);
    room.dispose();
    pmrem.dispose();
    scene.environment = env.texture;
    scene.environmentIntensity = 0.65;
    textures = createCabinTextures();
    materials = createCabinMaterials(textures);
    cabin = buildDeckCabin({ deck, layout, materials, textures, shadowMapSize: 1024 });
    // Keep the window openings clear of the illustrative exterior in the booking viewer.
    cabin.traverse(object => {
      if (object.isMesh && object.material === materials.exterior) object.visible = false;
      if (object.isMesh && object.geometry.type === "TubeGeometry") roofArches.push(object);
    });
    scene.add(cabin);
    enclosure = buildInteriorEnclosure(materials, textures, deckRearZ);
    scene.add(enclosure);
    const resize = () => {
      const width = container.clientWidth || 600;
      const height = container.clientHeight || 480;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      if (!camera.userData.initialized) {
        camera.userData.initialized = true;
        setCamera(view);
      } else render();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    controls.addEventListener("change", render);
    resize();

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let down = null;
    const pointers = new Map();
    const onDown = (event) => {
      down = [event.clientX, event.clientY];
      pointers.set(event.pointerId, [event.clientX, event.clientY]);
    };
    const onMove = (event) => {
      const previous = pointers.get(event.pointerId);
      if (!previous) return;
      pointers.set(event.pointerId, [event.clientX, event.clientY]);
      if (currentView === "overview" || pointers.size !== 1) return;
      const dx = event.clientX - previous[0];
      const dy = event.clientY - previous[1];
      const rotation = new THREE.Euler().setFromQuaternion(camera.quaternion, "YXZ");
      rotation.y -= dx * 0.004;
      rotation.x = THREE.MathUtils.clamp(rotation.x - dy * 0.004, -1.35, 1.35);
      camera.quaternion.setFromEuler(rotation);
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      controls.target.copy(camera.position).addScaledVector(forward, 4);
      render();
    };
    const onUp = (event) => {
      pointers.delete(event.pointerId);
      if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 6) { down = null; return; }
      down = null;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(pickables, false)[0];
      if (hit) {
        const number = hit.instanceId !== undefined
          ? hit.object.userData.seatNumbers[hit.instanceId]
          : hit.object.userData.seatNumber;
        if (["available", "selected"].includes(statusRef.current[number])) toggleRef.current?.(number);
      }
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointermove", onMove);
    renderer.domElement.addEventListener("pointerup", onUp);
    const onCancel = (event) => { pointers.delete(event.pointerId); down = null; };
    renderer.domElement.addEventListener("pointercancel", onCancel);
    new GLTFLoader().load(deck.type === "vip" ? "/models/seat-vip.glb" : "/models/seat-standard.glb", (gltf) => {
      if (disposed) {
        gltf.scene.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
        return;
      }
      model = gltf.scene;
      model.updateMatrixWorld(true);
      const leather = makeLeatherBump([3, 3]);
      const fabric = makeFabricBump([5, 5]);
      const perforated = makePerforatedBump([3, 3]);
      const leatherColor = makeUpholsteryColor();
      const fabricColor = makeUpholsteryColor(true);
      surfaceTextures.push(leather, fabric, perforated, leatherColor, fabricColor);
      const seatList = deck.rows.flatMap(row => row.seats);
      const shadowCanvas = document.createElement("canvas");
      shadowCanvas.width = shadowCanvas.height = 128;
      const shadowContext = shadowCanvas.getContext("2d");
      const gradient = shadowContext.createRadialGradient(64, 64, 8, 64, 64, 62);
      gradient.addColorStop(0, "rgba(0,0,0,.65)");
      gradient.addColorStop(0.55, "rgba(0,0,0,.28)");
      gradient.addColorStop(1, "rgba(0,0,0,0)");
      shadowContext.fillStyle = gradient;
      shadowContext.fillRect(0, 0, 128, 128);
      const contactTexture = new THREE.CanvasTexture(shadowCanvas);
      surfaceTextures.push(contactTexture);
      const contact = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(0.76, 1.12),
        new THREE.MeshBasicMaterial({ map: contactTexture, transparent: true, depthWrite: false }),
        seatList.length
      );
      const contactPose = new THREE.Object3D();
      contactPose.rotation.x = -Math.PI / 2;
      seatList.forEach((seat, i) => {
        contactPose.position.set(seat.x, 0.018, seat.z + 0.03);
        contactPose.updateMatrix();
        contact.setMatrixAt(i, contactPose.matrix);
      });
      scene.add(contact);
      // One instanced mesh per GLB material keeps the full cabin responsive on phones.
      model.traverse(object => {
        if (!object.isMesh) return;
        const material = object.material;
        const name = material.name.toLowerCase();
        if (name.includes("leather") || name.includes("insert") || name.includes("fabric")) {
          material.bumpMap = name.includes("fabric") ? fabric : name.includes("insert") ? perforated : leather;
          material.map = name.includes("fabric") ? fabricColor : leatherColor;
          material.bumpScale = name.includes("fabric") ? 0.009 : 0.006;
          material.roughness = Math.max(material.roughness, name.includes("fabric") ? 0.9 : 0.58);
          material.needsUpdate = true;
        } else if (name.includes("trim_red")) {
          material.color.set("#842235");
          material.roughness = 0.65;
        }
        const instances = new THREE.InstancedMesh(object.geometry, material, seatList.length);
        const translation = new THREE.Matrix4();
        seatList.forEach((seat, i) => {
          translation.makeTranslation(seat.x, 0.015, seat.z);
          instances.setMatrixAt(i, translation.clone().multiply(object.matrixWorld));
        });
        instances.instanceMatrix.needsUpdate = true;
        instances.userData.seatNumbers = seatList.map(seat => seat.number);
        instances.castShadow = true;
        instances.receiveShadow = true;
        scene.add(instances);
        pickables.push(instances);
      });
      for (const seat of seatList) {
          const map = makeLabel(seat.number, statusRef.current[seat.number] || "available");
          labelTextures.add(map);
          const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: true, depthWrite: false, transparent: true }));
          sprite.position.set(seat.x, 1.62, seat.z + 0.04);
          sprite.scale.set(0.32, 0.2, 1);
          sprite.userData = { seatNumber: seat.number, status: statusRef.current[seat.number] || "available" };
          labels.set(seat.number, sprite);
          pickables.push(sprite);
          scene.add(sprite);
      }
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;
      setState("ready");
      render();
    }, undefined, () => { if (!disposed) setState("error"); });

    return () => {
      disposed = true;
      sceneRef.current = null;
      observer.disconnect();
      controls.removeEventListener("change", render);
      controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("pointerup", onUp);
      renderer.domElement.removeEventListener("pointercancel", onCancel);
      const geometries = new Set();
      const mats = new Set();
      const collect = (object) => {
        if (object.isMesh) {
          geometries.add(object.geometry);
          (Array.isArray(object.material) ? object.material : [object.material]).forEach(m => mats.add(m));
        }
        if (object.isSprite) mats.add(object.material);
      };
      scene.traverse(collect);
      if (model) model.traverse(collect);
      geometries.forEach(g => g.dispose());
      mats.forEach(m => m.dispose());
      labelTextures.forEach(t => t.dispose());
      surfaceTextures.forEach(t => t.dispose());
      if (textures) Object.values(textures).forEach(t => t.dispose());
      env?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, [mode, deck, layout, capacity]);

  useEffect(() => { sceneRef.current?.updateLabels(); }, [statuses]);
  const changeView = (next) => { setView(next); sceneRef.current?.setCamera(next); };
  const deckIndex = layout.decks.findIndex(d => d.id === deck.id);
  const changeDeck = (id) => {
    if (id === deckId) sceneRef.current?.setCamera("inside");
    setDeckId(id);
    setView("inside");
  };

  return (
    <section className="cabin-viewer" aria-label="Visor de cabina y selección de asientos">
      <div className="cabin-heading">
        <div><div className="cabin-kicker"><Layers size={14} /> Distribución de la unidad</div>
          <h2>Elige tu asiento</h2>
          <p>Explora la cabina y selecciona un asiento disponible.</p>
        </div>
        <div className="cabin-mode" aria-label="Tipo de vista">
          <button type="button" className={mode === "3d" ? "active" : ""} onClick={() => setMode("3d")} aria-pressed={mode === "3d"}><Box size={16}/> 3D</button>
          <button type="button" className={mode === "plan" ? "active" : ""} onClick={() => setMode("plan")} aria-pressed={mode === "plan"}><Grid2X2 size={16}/> Plano</button>
        </div>
      </div>
      <div className="cabin-decks" role="group" aria-label="Piso del autobús">
        {layout.decks.map(d => <button type="button" key={d.id} onClick={() => changeDeck(d.id)} className={deck.id === d.id ? "active" : ""} aria-pressed={deck.id === d.id}>
          <span>{d.name}</span><small>{d.service} · {d.capacity} asientos</small>
        </button>)}
      </div>
      <div className="cabin-stage">
        {mode === "3d" ? <>
          <div className="cabin-canvas" ref={mountRef} aria-label="Vista tridimensional de la cabina. Usa el plano para seleccionar con el teclado." />
          {state !== "ready" && <div className="cabin-overlay">{state === "loading" ? "Cargando cabina 3D…" : "No se pudo cargar la cabina 3D en este dispositivo."}
            {state === "error" && <button type="button" onClick={() => setMode("plan")}>Abrir plano</button>}</div>}
          {state === "ready" && <div className="cabin-tools">
            <button type="button" aria-pressed={view === "overview"} onClick={() => changeView("overview")} title="Restablecer vista"><RotateCcw size={16}/><span>General</span></button>
            <button type="button" aria-pressed={view === "inside"} onClick={() => changeView("inside")} title="Vista interior"><Scan size={16}/><span>Interior</span></button>
            <button type="button" aria-pressed={view === "stairs"} onClick={() => changeView("stairs")} title={deck.id === "lower" ? "Ver servicios" : "Ver escalera"}>
              {deck.id === "lower" ? <Bath size={16}/> : <ArrowUpDown size={16}/>}<span>{deck.id === "lower" ? "Servicios" : "Escalera"}</span>
            </button>
          </div>}
        </> : <div className="cabin-plan">
          <div className="plan-front">Frente del autobús · Conductor</div>
          {deck.id === "lower" && <section className="plan-rear" aria-label="Servicios detrás del conductor">
            <div className="plan-rear-title">Detrás del conductor</div>
            <div className="plan-rear-services">
              <div className="plan-service"><Bath size={22} aria-hidden="true"/><span>Baño</span></div>
              <div className="plan-service"><ArrowUpDown size={22} aria-hidden="true"/><span>Escaleras</span></div>
            </div>
          </section>}
          {deck.stairsAfterRow < 0 && <div className="plan-stairs"><ArrowUpDown size={17}/> Escalera</div>}
          {deck.rows.map(row => <Fragment key={row.row}><div className="plan-row" style={{ "--cols": deck.type === "vip" ? "1fr 1fr .65fr 1fr" : "1fr 1fr .65fr 1fr 1fr" }}>
            {Array.from({ length: deck.type === "vip" ? 4 : 5 }, (_, col) => {
              if (col === 2) return <span key={col}/>;
              const seat = row.seats[col < 2 ? col : col - 1];
              if (!seat) return <span key={col}/>;
              const status = statuses[seat.number];
              return <button type="button" key={col} className={"plan-seat " + status} disabled={status === "occupied" || status === "blocked"} aria-pressed={status === "selected"} onClick={() => onToggleSeat?.(seat.number)} aria-label={"Asiento " + seat.number + ", " + status}>{seat.number}</button>;
            })}
          </div>{row.row === deck.stairsAfterRow && <div className="plan-stairs"><ArrowUpDown size={17}/> Escalera</div>}</Fragment>)}
          <div className="plan-front plan-back">Parte trasera del autobús</div>
        </div>}
      </div>
      <div className="cabin-caption">
        <span><Rotate3D size={16}/> {mode === "3d" ? "Pulsa una butaca · Arrastra para girar · Pellizca para acercar" : "Selecciona un asiento en el plano"}</span>
        <span><Armchair size={16}/> {deck.seatLabel} · {deck.distribution}</span>
      </div>
      <div className="cabin-legend">
        <span><i className="available"/> Disponible</span><span><i className="selected"/> Seleccionado</span><span><i className="occupied"/> Ocupado / bloqueado</span>
      </div>
      <div className="cabin-bottom">
        <span>{deck.name} · {deck.capacity} plazas</span>
        <div>
          <button type="button" disabled={deckIndex <= 0} onClick={() => changeDeck(layout.decks[deckIndex - 1].id)} aria-label="Piso anterior"><ChevronLeft size={17}/></button>
          <button type="button" disabled={deckIndex >= layout.decks.length - 1} onClick={() => changeDeck(layout.decks[deckIndex + 1].id)} aria-label="Piso siguiente"><ChevronRight size={17}/></button>
        </div>
      </div>
    </section>
  );
}
