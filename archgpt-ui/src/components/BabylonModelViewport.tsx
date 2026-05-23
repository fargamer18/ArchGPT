"use client";

import { forwardRef, useImperativeHandle, useEffect, useRef, useState } from "react";
import * as BABYLON from "babylonjs";

type BabylonModelViewportProps = {
  babylonCode?: string;
  className?: string;
};

export type BabylonModelViewportHandle = {
  captureImage: () => string | null;
};

export const BabylonModelViewport = forwardRef<BabylonModelViewportHandle, BabylonModelViewportProps>(({ 
  babylonCode,
  className = ""
}, ref) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BABYLON.Engine | null>(null);
  const sceneRef = useRef<BABYLON.Scene | null>(null);
  const [loading, setLoading] = useState(false);

  useImperativeHandle(ref, () => ({
    captureImage: () => {
      if (!engineRef.current || !sceneRef.current) return null;
      // Babylon capture logic
      return null; // Placeholder for now
    }
  }));

  useEffect(() => {
    if (!canvasRef.current) return;

    const engine = new BABYLON.Engine(canvasRef.current, true);
    engineRef.current = engine;
    
    const createScene = () => {
      const scene = new BABYLON.Scene(engine);
      scene.clearColor = new BABYLON.Color4(0.03, 0.04, 0.07, 1);
      
      const camera = new BABYLON.ArcRotateCamera("camera", Math.PI, Math.PI / 2.5, 100, new BABYLON.Vector3(0, 10, 0), scene);
      camera.attachControl(canvasRef.current, true);
      
      const light = new BABYLON.HemisphericLight("light", new BABYLON.Vector3(0, 1, 0), scene);
      light.intensity = 0.7;
      
      const ground = BABYLON.MeshBuilder.CreateGround("ground", { width: 200, height: 200 }, scene);
      const groundMat = new BABYLON.StandardMaterial("groundMat", scene);
      groundMat.diffuseColor = new BABYLON.Color3(0.1, 0.1, 0.1);
      ground.material = groundMat;

      return scene;
    };

    const scene = createScene();
    sceneRef.current = scene;

    if (babylonCode) {
      setLoading(true);
      try {
        console.log(`[BabylonView] Executing generated code (length: ${babylonCode.length})`);
        
        // We expect babylonCode to be a string of JS that uses 'scene', 'engine', 'BABYLON'
        const executeCode = new Function('scene', 'engine', 'BABYLON', 
          'try { ' +
          '  (function() { ' +
          '    const context = { scene, engine, BABYLON }; ' +
          '    ' + babylonCode + 
          '  })(); ' +
          '} catch (e) { ' +
          '  console.error("Babylon Execution Error:", e); ' +
          '}'
        );
        
        if (typeof executeCode === 'function') {
          executeCode(scene, engine, BABYLON);
        } else {
          console.error("Babylon: Failed to create execution function - result is not a function", executeCode);
        }
      } catch (err) {
        console.error("Failed to parse or execute Babylon code:", err);
      }
      setLoading(false);
    }

    engine.runRenderLoop(() => {
      scene.render();
    });

    const handleResize = () => engine.resize();
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      scene.dispose();
      engine.dispose();
    };
  }, [babylonCode]);

  return (
    <div className={`relative overflow-hidden rounded-[26px] border border-blue-400/15 bg-black min-h-[390px] ${className}`}>
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full touch-none" />
      <div className="absolute top-4 left-4 z-10 px-3 py-1 bg-blue-500/20 border border-blue-500/30 rounded-full text-[10px] text-blue-200 uppercase tracking-widest font-bold">
        {loading ? "Generating Architecture..." : "BabylonJS 3D Render"}
      </div>
    </div>
  );
});

export default BabylonModelViewport;
