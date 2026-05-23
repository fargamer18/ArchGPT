"use client";

import { forwardRef, useImperativeHandle, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { parseHouseDsl, type HouseDslShape } from "../lib/houseDsl";
import { generateHardcodedPlan, type ArchitecturalPlan } from "../lib/topologySolver";

type HouseModelViewportProps = {
  dslSource?: string;
  semanticIR?: any; 
  embedded?: boolean;
  externalModelUrl?: string;
  onFootprintExtracted?: (width: number, depth: number) => void;
  cleanMode?: boolean;
  plotWidth?: number;
  plotDepth?: number;
};

export type HouseModelViewportHandle = {
  captureImage: () => string | null;
};

const WALL_HEIGHT = 10; 
const FLOOR_HEIGHT = 11; 

const TYPE_COLORS: Record<string, string> = {
  SOCIAL: "#4c1d95",
  PRIVATE: "#1e1b4b",
  WET: "#0ea5e9",
  SERVICE: "#1f2937",
  core: "#f472b6",
  wall: "#2a1d45",
  door: "#7c4a21",
};

/** 🚨 LEVEL 23.3: Multistory Topological 3D Renderer */
function buildTopologicalGroup(semanticIR: any) {
  const group = new THREE.Group();
  const nodes = semanticIR?.nodes || [];
  const plotSize = semanticIR?.plot ? { w: semanticIR.plot.width, h: semanticIR.plot.depth } : { w: 30, h: 25 };

  const totalStoreys = semanticIR?.building?.totalStoreys || 3;
  const levels = Array.from({ length: totalStoreys }, (_, i) => i + 1);
  
  levels.forEach(level => {
    const plan = generateHardcodedPlan(nodes, plotSize, level, semanticIR?.styleContext);
    if (plan.rooms.length === 0 && level !== 1) return;

    const floorGroup = new THREE.Group();
    floorGroup.position.y = (level - 1) * FLOOR_HEIGHT;

    const wallMatExterior = new THREE.MeshStandardMaterial({ color: "#4c1d95", roughness: 0.6, metalness: 0.1, transparent: true, opacity: 0.9 });
    const wallMatInterior = new THREE.MeshStandardMaterial({ color: "#1f2937", roughness: 0.8, metalness: 0.1, transparent: true, opacity: 0.55 });
    const roomMatBase = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.25, roughness: 0.1 });

    plan.rooms.forEach(room => {
      const geo = new THREE.BoxGeometry(room.w, WALL_HEIGHT, room.h);
      const mat = roomMatBase.clone();
      mat.color.set(TYPE_COLORS[room.category] || "#ffffff");
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(room.x + room.w/2 - plan.plot.w/2, WALL_HEIGHT/2, room.y + room.h/2 - plan.plot.h/2);
      floorGroup.add(mesh);
    });

    plan.walls.forEach(wall => {
      const dx = wall.p2.x - wall.p1.x;
      const dy = wall.p2.y - wall.p1.y;
      const len = Math.sqrt(dx*dx + dy*dy);
      const angle = Math.atan2(dy, dx);
      const thickness = wall.type === 'exterior' ? wall.thickness * 1.6 : wall.thickness;
      
      const wallGeo = new THREE.BoxGeometry(len, WALL_HEIGHT, thickness);
      const wallMesh = new THREE.Mesh(wallGeo, wall.type === 'exterior' ? wallMatExterior : wallMatInterior);
      wallMesh.position.set((wall.p1.x + wall.p2.x)/2 - plan.plot.w/2, WALL_HEIGHT/2, (wall.p1.y + wall.p2.y)/2 - plan.plot.h/2);
      wallMesh.rotation.y = -angle;
      floorGroup.add(wallMesh);
    });

    group.add(floorGroup);
  });

  const totalHeight = WALL_HEIGHT + (levels.length - 1) * FLOOR_HEIGHT;
  const shellGeo = new THREE.BoxGeometry(plotSize.w, totalHeight, plotSize.h);
  const shellMat = new THREE.MeshStandardMaterial({ color: "#312e81", transparent: true, opacity: 0.08, wireframe: true });
  const shellMesh = new THREE.Mesh(shellGeo, shellMat);
  shellMesh.position.set(0, totalHeight / 2, 0);
  group.add(shellMesh);

  return group;
}

function buildDslGroup(parsedModel: ReturnType<typeof parseHouseDsl>) {
  const group = new THREE.Group();
  parsedModel.shapes.forEach(shape => {
    const w = shape.width || 1;
    const h = shape.height || 1;
    const d = shape.depth || 1;
    let geo;
    if (shape.type === 'cylinder' || shape.type === 'core') {
      geo = new THREE.CylinderGeometry(shape.radius || w/2, shape.radius || w/2, h);
    } else {
      geo = new THREE.BoxGeometry(w, h, d);
    }
    const mat = new THREE.MeshStandardMaterial({ 
      color: shape.color || "#ffffff",
      transparent: (shape.opacity ?? 1) < 1,
      opacity: shape.opacity ?? 1,
      roughness: shape.roughness ?? 0.8,
      metalness: shape.metallic ?? 0.1,
    });
    const mesh = new THREE.Mesh(geo, mat);
    if (shape.position) mesh.position.set(...shape.position);
    if (shape.rotation) mesh.rotation.set(...shape.rotation);
    group.add(mesh);
  });
  return group;
}

function disposeObject(object: THREE.Object3D) {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else if (material) material.dispose();
  });
}

function frameCamera(camera: THREE.PerspectiveCamera, controls: OrbitControls, object: THREE.Object3D, embedded: boolean) {
  const bounds = new THREE.Box3().setFromObject(object);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const maxDimension = Math.max(size.x, size.y, size.z, 30);
  const distance = maxDimension * (embedded ? 1.5 : 2.0) + 20;

  camera.position.set(center.x + distance, center.y + distance * 0.8, center.z + distance);
  controls.target.copy(center);
  controls.update();
}

function cleanMesh(object: THREE.Object3D) {
  const toRemove: THREE.Object3D[] = [];
  object.traverse((child) => {
    const name = child.name.toLowerCase();
    if (name.includes("ground") || name.includes("plane") || name.includes("floor") || name.includes("terrain") || name.includes("peg")) {
       if (child instanceof THREE.Mesh) {
         const box = new THREE.Box3().setFromObject(child);
         const size = new THREE.Vector3();
         box.getSize(size);
         if ((size.y < 1 && (size.x > 50 || size.z > 50)) || (size.x < 1 && size.z < 1)) {
           toRemove.push(child);
         }
       } else if (name.includes("peg")) {
         toRemove.push(child);
       }
    }
  });
  toRemove.forEach(obj => {
    if (obj.parent) obj.parent.remove(obj);
  });
}

export const HouseModelViewport = forwardRef<HouseModelViewportHandle, HouseModelViewportProps>(({ 
  dslSource = "", 
  semanticIR, 
  embedded = false,
  externalModelUrl,
  onFootprintExtracted,
  cleanMode = true,
  plotWidth,
  plotDepth
}, ref) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const modelGroupRef = useRef<THREE.Group | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const [loading, setLoading] = useState(false);

  useImperativeHandle(ref, () => ({
    captureImage: () => {
      if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return null;
      
      // 🚨 AI VISION OPTIMIZATION: 
      // Temporarily switch to white background and disable fog for the snapshot 
      // so the AI has perfect contrast and doesn't see a "blank" dark screen.
      const originalBg = sceneRef.current.background;
      const originalFog = sceneRef.current.fog;
      
      sceneRef.current.background = new THREE.Color("#ffffff");
      sceneRef.current.fog = null;
      
      rendererRef.current.render(sceneRef.current, cameraRef.current);
      const dataUrl = rendererRef.current.domElement.toDataURL("image/jpeg", 0.9);
      
      // Restore original dark theme for the user
      sceneRef.current.background = originalBg;
      sceneRef.current.fog = originalFog;
      rendererRef.current.render(sceneRef.current, cameraRef.current);
      
      return dataUrl;
    }
  }));

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    scene.background = new THREE.Color("#080a11");
    scene.fog = new THREE.Fog("#080a11", 100, 400);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    rendererRef.current = renderer;
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const camera = new THREE.PerspectiveCamera(40, container.clientWidth / container.clientHeight, 0.1, 2000);
    cameraRef.current = camera;
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.5);
    sun.position.set(50, 100, 50);
    scene.add(sun);

    const grid = new THREE.GridHelper(400, 40, 0x444444, 0x222222);
    scene.add(grid);

    const modelGroup = new THREE.Group();
    scene.add(modelGroup);
    modelGroupRef.current = modelGroup;

    if (externalModelUrl) {
      setLoading(true);
      const url = externalModelUrl.toLowerCase();
      const isGltf = url.includes(".glb") || url.includes(".gltf") || url.includes("sketchfab.com");
      const isFbx = url.includes(".fbx");
      
      const onLoaded = (objOrScene: any) => {
        const content = isGltf ? objOrScene.scene : objOrScene;
        if (cleanMode) cleanMesh(content);
        
        // --- 🚨 NEW SCALING LOGIC ---
        // 1. Center the geometry so scaling works from the origin
        const initialBox = new THREE.Box3().setFromObject(content);
        const center = new THREE.Vector3();
        initialBox.getCenter(center);
        content.position.sub(center); // Move the mesh to 0,0,0
        
        // 2. Scale exactly to the plot dimensions
        if (plotWidth && plotDepth) {
          const rawSize = new THREE.Vector3();
          initialBox.getSize(rawSize);
          
          if (rawSize.x > 0 && rawSize.z > 0) {
            const scaleX = plotWidth / rawSize.x;
            const scaleZ = plotDepth / rawSize.z;
            const scaleY = (scaleX + scaleZ) / 2; // Keep height proportional
            content.scale.set(scaleX, scaleY, scaleZ);
          }
        }
        // ---------------------------

        modelGroup.add(content);
        
        // 3. Re-calculate the footprint after scaling
        const finalBox = new THREE.Box3().setFromObject(content);
        const finalSize = new THREE.Vector3();
        finalBox.getSize(finalSize);
        
        if (onFootprintExtracted) {
          onFootprintExtracted(Math.round(finalSize.x), Math.round(finalSize.z));
        }

        frameCamera(camera, controls, modelGroup, embedded);
        setLoading(false);
      };

      const onError = (err: any) => {
        console.error("Failed to load external model:", err);
        setLoading(false);
      };

      if (isGltf) {
        const loader = new GLTFLoader();
        loader.load(externalModelUrl, onLoaded, undefined, onError);
      } else if (isFbx) {
        const loader = new FBXLoader();
        loader.load(externalModelUrl, onLoaded, undefined, onError);
      } else {
        const loader = new OBJLoader();
        loader.load(externalModelUrl, onLoaded, undefined, onError);
      }
    } else {
      const content = semanticIR ? buildTopologicalGroup(semanticIR) : new THREE.Group();
      modelGroup.add(content);
      frameCamera(camera, controls, modelGroup, embedded);
    }

    let animationFrameId: number;
    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animationFrameId);
      disposeObject(modelGroup);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, [semanticIR, embedded, externalModelUrl]);

  return (
    <div className={`relative overflow-hidden rounded-[26px] border border-purple-400/15 bg-black ${embedded ? "min-h-[290px]" : "min-h-[390px]"}`}>
      <div ref={containerRef} className="absolute inset-0" />
      <div className="absolute top-4 left-4 z-10 px-3 py-1 bg-purple-500/20 border border-purple-500/30 rounded-full text-[10px] text-purple-200 uppercase tracking-widest font-bold">
        {loading ? "Downloading Model..." : externalModelUrl ? "Internet Model Loaded" : semanticIR ? "Topological 3D Sync" : "Draft Preview"}
      </div>
    </div>
  );
});

export default HouseModelViewport;
