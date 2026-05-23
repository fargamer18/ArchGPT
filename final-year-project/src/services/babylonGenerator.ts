export interface BabylonSceneConfig {
  width: number;
  height: number;
  materials: Array<{
    name: string;
    color: string;
    texture?: string;
  }>;
  meshes: Array<{
    type: string;
    name: string;
    position: [number, number, number];
    scaling: [number, number, number];
    rotation?: [number, number, number];
    material: string;
  }>;
}

export function generateBabylonSceneWrapper(
  babylonCode: string,
  sceneConfig: BabylonSceneConfig
): string {
  return `
import * as BABYLON from "babylonjs";

export function createStructure(canvas: HTMLCanvasElement): BABYLON.Scene {
  const engine = new BABYLON.Engine(canvas, true);
  const scene = new BABYLON.Scene(engine);

  // Lighting setup
  const light = new BABYLON.HemisphericLight(
    "light",
    new BABYLON.Vector3(0, 1, 0),
    scene
  );
  light.intensity = 0.7;

  const sunLight = new BABYLON.PointLight(
    "sunLight",
    new BABYLON.Vector3(50, 50, 50),
    scene
  );
  sunLight.intensity = 0.5;

  // Ground
  const ground = BABYLON.MeshBuilder.CreateGround(
    "ground",
    { width: 200, height: 200 },
    scene
  );
  const groundMaterial = new BABYLON.StandardMaterial("groundMat", scene);
  groundMaterial.diffuse = new BABYLON.Color3(0.4, 0.6, 0.4);
  ground.material = groundMaterial;

  // Camera setup
  const camera = new BABYLON.ArcRotateCamera(
    "camera",
    Math.PI,
    Math.PI / 2.5,
    100,
    new BABYLON.Vector3(0, 20, 0),
    scene
  );
  camera.attachControl(canvas, true);

  // User-defined structure code
  ${babylonCode}

  // Render loop
  engine.runRenderLoop(() => {
    scene.render();
  });

  // Responsive
  window.addEventListener("resize", () => {
    engine.resize();
  });

  return scene;
}

export default createStructure;
`;
}

export function generateBabylonExampleStructure(): string {
  return `
// Example: Creating a simple house structure
const house = BABYLON.MeshBuilder.CreateBox("house", { width: 20, height: 15, depth: 15 }, scene);
house.position = new BABYLON.Vector3(0, 7.5, 0);

// Roof - Pyramid shape
const roof = BABYLON.MeshBuilder.CreateCylinder("roof", { height: 8, diameterTop: 0, diameterBottom: 25, tessellation: 4 }, scene);
roof.position = new BABYLON.Vector3(0, 15, 0);

// Apply materials
const wallMaterial = new BABYLON.StandardMaterial("wallMat", scene);
wallMaterial.diffuse = new BABYLON.Color3(1, 0.9, 0.8);
house.material = wallMaterial;

const roofMaterial = new BABYLON.StandardMaterial("roofMat", scene);
roofMaterial.diffuse = new BABYLON.Color3(0.8, 0.2, 0.2);
roof.material = roofMaterial;

// Door
const door = BABYLON.MeshBuilder.CreateBox("door", { width: 3, height: 8, depth: 0.5 }, scene);
door.position = new BABYLON.Vector3(0, 4, -7.5);

const doorMaterial = new BABYLON.StandardMaterial("doorMat", scene);
doorMaterial.diffuse = new BABYLON.Color3(0.5, 0.3, 0.1);
door.material = doorMaterial;

// Windows
for (let i = 0; i < 4; i++) {
  const window = BABYLON.MeshBuilder.CreateBox("window_" + i, { width: 2, height: 2, depth: 0.3 }, scene);
  const angle = (i / 4) * Math.PI * 2;
  window.position = new BABYLON.Vector3(
    Math.cos(angle) * 9,
    8,
    Math.sin(angle) * 9
  );

  const windowMaterial = new BABYLON.StandardMaterial("windowMat_" + i, scene);
  windowMaterial.diffuse = new BABYLON.Color3(0.5, 0.8, 1);
  window.material = windowMaterial;
}
`;
}

export function generateBabylonFromConfig(config: BabylonSceneConfig): string {
  let code = "// Generated Babylon.js Structure Code\n\n";

  // Generate materials
  code += "// Define materials\n";
  config.materials.forEach((mat) => {
    const rgbColor = hexToRgb(mat.color);
    code += `const ${mat.name}Material = new BABYLON.StandardMaterial("${mat.name}", scene);\n`;
    code += `${mat.name}Material.diffuse = new BABYLON.Color3(${rgbColor.r}, ${rgbColor.g}, ${rgbColor.b});\n`;
    if (mat.texture) {
      code += `${mat.name}Material.emissiveTexture = new BABYLON.Texture("${mat.texture}", scene);\n`;
    }
  });

  code += "\n// Generate meshes\n";

  // Generate meshes
  config.meshes.forEach((mesh) => {
    const materialVar = config.materials.find(
      (m) => m.name === mesh.material
    )?.name;
    code += generateMeshCode(mesh, materialVar || "default");
  });

  return code;
}

function generateMeshCode(
  mesh: {
    type: string;
    name: string;
    position: [number, number, number];
    scaling: [number, number, number];
    rotation?: [number, number, number];
    material: string;
  },
  materialVar: string
): string {
  const { type, name, position, scaling, rotation, material } = mesh;

  const meshTypeMap: Record<string, string> = {
    box: "CreateBox",
    sphere: "CreateSphere",
    cylinder: "CreateCylinder",
    pyramid: "CreateCylinder", // Simulate with cylinder
    plane: "CreateGround",
    torus: "CreateTorus",
    tube: "CreateTube",
  };

  const babylonType = meshTypeMap[type.toLowerCase()] || "CreateBox";
  const dimensionParams =
    type.toLowerCase() === "pyramid"
      ? `{ height: ${scaling[1]}, diameterTop: 0, diameterBottom: ${scaling[0] * 2}, tessellation: 4 }`
      : `{ width: ${scaling[0]}, height: ${scaling[1]}, depth: ${scaling[2]} }`;

  let code = `const ${name} = BABYLON.MeshBuilder.${babylonType}("${name}", ${dimensionParams}, scene);\n`;
  code += `${name}.position = new BABYLON.Vector3(${position[0]}, ${position[1]}, ${position[2]});\n`;

  if (rotation) {
    code += `${name}.rotation = new BABYLON.Vector3(${rotation[0]}, ${rotation[1]}, ${rotation[2]});\n`;
  }

  code += `${name}.material = ${materialVar}Material;\n\n`;

  return code;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result
    ? {
        r: parseInt(result[1], 16) / 255,
        g: parseInt(result[2], 16) / 255,
        b: parseInt(result[3], 16) / 255,
      }
    : { r: 1, g: 1, b: 1 };
}

export function validateBabylonCode(code: string): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  // Basic validation
  if (!code.includes("BABYLON")) {
    errors.push("Code must reference BABYLON library");
  }

  if (!code.includes("scene")) {
    errors.push("Code must reference 'scene' object");
  }

  // Check for common syntax errors
  const openBraces = (code.match(/\{/g) || []).length;
  const closeBraces = (code.match(/\}/g) || []).length;
  if (openBraces !== closeBraces) {
    errors.push("Mismatched braces");
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
