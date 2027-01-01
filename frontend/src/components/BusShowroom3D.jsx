import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Camera, Rotate3D, RotateCcw } from "lucide-react";

const REFERENCE_IMAGE = "/images/peru-intercity-coach.jpg";

export default function BusShowroom3D({ glbUrl = null, height = 500 }) {
  const mountRef = useRef(null);
  const cameraControlRef = useRef(null);
  const cameraPoseRef = useRef(null);
  const [modelState, setModelState] = useState(glbUrl ? "loading" : "missing");

  useEffect(() => {
    setModelState(glbUrl ? "loading" : "missing");
    if (!glbUrl || !mountRef.current) return undefined;

    const container = mountRef.current;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#e7ebef");

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
    camera.position.set(13, 5, 13);

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch {
      setModelState("error");
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.replaceChildren(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnvironment = new RoomEnvironment();
    const environment = pmrem.fromScene(roomEnvironment, 0.04);
    roomEnvironment.dispose();
    pmrem.dispose();
    scene.environment = environment.texture;

    scene.add(new THREE.HemisphereLight(0xf4f8fc, 0x7b8490, 1.8));
    const keyLight = new THREE.DirectionalLight(0xfff4df, 3.2);
    keyLight.position.set(12, 18, 10);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xd5e3ef, 1.25);
    fillLight.position.set(-12, 8, -8);
    scene.add(fillLight);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshStandardMaterial({ color: "#b9bec1", roughness: 0.86 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    floor.receiveShadow = true;
    scene.add(floor);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;

    let activeModel = null;
    let disposed = false;
    let initialCameraPosition = null;
    let initialTarget = null;
    const render = () => renderer.render(scene, camera);
    cameraControlRef.current = (position, target) => {
      if (!position && !initialCameraPosition) return;
      if (position) camera.position.set(...position);
      else camera.position.copy(initialCameraPosition);
      controls.target.copy(target || initialTarget);
      controls.update();
      render();
    };
    controls.addEventListener("change", render);

    const resize = () => {
      const width = container.clientWidth || 800;
      const viewHeight = container.clientHeight || height;
      camera.aspect = width / viewHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(width, viewHeight);
      render();
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    resize();

    const loader = new GLTFLoader();
    loader.load(
      glbUrl,
      (gltf) => {
        if (disposed) return;
        const model = gltf.scene;
        const bounds = new THREE.Box3().setFromObject(model);
        const size = bounds.getSize(new THREE.Vector3());
        const center = bounds.getCenter(new THREE.Vector3());
        const scale = 12 / Math.max(size.x, size.y, size.z, 1);
        const scaledSize = size.multiplyScalar(scale);
        model.scale.setScalar(scale);
        model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
        model.traverse((object) => {
          if (object.isMesh) {
            object.castShadow = true;
            object.receiveShadow = true;
          }
        });
        activeModel = model;
        scene.add(model);
        initialTarget = new THREE.Vector3(0, scaledSize.y / 2, 0);
        const modelRadius = scaledSize.length() / 2;
        const initialDistance = modelRadius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.08;
        const initialDirection = new THREE.Vector3(1, 0.24, 1).normalize();
        initialCameraPosition = initialTarget.clone().addScaledVector(initialDirection, initialDistance);
        cameraPoseRef.current = {
          position: initialCameraPosition.clone(),
          target: initialTarget.clone(),
          distance: initialDistance,
        };
        controls.minDistance = Math.max(2, modelRadius * 0.55);
        controls.maxDistance = initialDistance * 3;
        controls.target.copy(initialTarget);
        camera.position.copy(initialCameraPosition);
        controls.update();
        setModelState("ready");
        render();
      },
      undefined,
      () => {
        if (!disposed) setModelState("error");
      }
    );

    return () => {
      disposed = true;
      cameraControlRef.current = null;
      cameraPoseRef.current = null;
      resizeObserver.disconnect();
      controls.removeEventListener("change", render);
      controls.dispose();
      if (activeModel) {
        activeModel.traverse((object) => {
          if (object.isMesh) {
            object.geometry.dispose();
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            materials.forEach((material) => material.dispose());
          }
        });
        scene.remove(activeModel);
      }
      environment.dispose();
      renderer.dispose();
      container.replaceChildren();
    };
  }, [glbUrl, height]);

  const presets = [
    { label: "Frontal", direction: [0, 0.12, 1] },
    { label: "Lateral", direction: [1, 0.12, 0] },
    { label: "Oblicua", direction: [1, 0.24, 1] },
  ];

  const showReference = modelState !== "ready";

  return (
    <section className="viewer-box fleet-viewer" style={{ height }} aria-label="Visor de autobús">
      {showReference && (
        <div className="viewer-reference">
          <img src={REFERENCE_IMAGE} alt="Autobús interprovincial peruano; fotografía referencial" />
          <div className="viewer-reference-note">
            <strong>{modelState === "error" ? "No se pudo cargar el modelo 3D" : modelState === "loading" ? "Cargando modelo 3D…" : "Modelo 3D no configurado"}</strong>
            <span>
              {modelState === "error"
                ? "Revisa la URL GLB/GLTF y vuelve a intentarlo."
                : "Fotografía referencial. El visor 3D aparece al agregar un modelo GLB/GLTF autorizado."}
            </span>
          </div>
        </div>
      )}
      <div
        ref={mountRef}
        className="fleet-viewer-canvas"
        style={{ visibility: modelState === "ready" ? "visible" : "hidden" }}
      />
      {modelState === "ready" && (
        <div className="viewer-controls" aria-label="Ángulos de observación">
          <span><Rotate3D size={16} /> Arrastra para girar · rueda o pellizca para zoom</span>
          <div>
            <Camera size={15} aria-hidden="true" />
            {presets.map((preset) => (
              <button
                type="button"
                key={preset.label}
                onClick={() => {
                  const direction = new THREE.Vector3(...preset.direction).normalize();
                  const pose = cameraPoseRef.current;
                  if (pose) {
                    cameraControlRef.current?.(
                      direction.multiplyScalar(pose.distance).add(pose.target).toArray(),
                      pose.target
                    );
                  }
                }}
              >
                {preset.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => cameraControlRef.current?.(null)}
              aria-label="Restablecer vista del autobús"
            >
              <RotateCcw size={14} /> Restablecer
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
