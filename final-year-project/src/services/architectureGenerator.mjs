import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Library is in the sibling archgpt-ui project
const LIBRARY_ROOT = path.join(__dirname, "..", "..", "..", "archgpt-ui", "public", "library");

/**
 * Load library models from the archgpt-ui/public/library directory
 * Returns a context string for LLM to use as reference
 */
export async function getLibraryContext() {
  const categories = [
    "apartment",
    "bungalow",
    "farmhouse",
    "indian",
    "minimal",
    "modern",
    "villa",
  ];

  const modelDescriptions = {
    apartment: "Modern apartment buildings with multiple units",
    bungalow: "Single-story residential bungalow structures",
    farmhouse: "Large farmhouse designs with open spaces",
    indian: "Indian architectural style residential homes",
    minimal: "Minimalist contemporary designs",
    modern: "Modern house designs with clean lines",
    villa: "Luxury villa structures with multiple stories",
  };

  let context =
    "# Available 3D Model Library Reference\n\n" +
    "You have access to reference 3D models. You can load these models in BabylonJS using:\n" +
    "BABYLON.SceneLoader.ImportMesh('', '/library/CATEGORY/', 'FILENAME', scene, function(newMeshes) { ... });\n\n";

  for (const category of categories) {
    try {
      const categoryPath = path.join(LIBRARY_ROOT, category);
      const files = await readdir(categoryPath);
      
      const modelFiles = files.filter(f => 
        f.endsWith(".glb") || f.endsWith(".obj") || f.endsWith(".gltf")
      );

      if (modelFiles.length === 0) continue;

      context += `## ${category.toUpperCase()}\n`;
      context += `Description: ${modelDescriptions[category] || "Architectural model"}\n`;
      context += `Models available:\n`;
      
      for (const file of modelFiles) {
        context += `- File: ${file}\n`;
        context += `  Code: BABYLON.SceneLoader.ImportMesh('', '/library/${category}/', '${file}', scene);\n`;
      }
      context += `\n`;
    } catch (err) {
      // Category might not exist or be unreadable
      console.warn(`Library category ${category} skipped: ${err.message}`);
    }
  }

  context +=
    "\nWhen generating BabylonJS code, you can EITHER build structures using primitives (MeshBuilder) OR import these reference models.\n";
  context +=
    "Mixing both is encouraged for realistic architectural visualizations.\n";

  return context;
}

/**
 * Call the external ArchGPT API or local vLLM to generate BabylonJS structure code
 */
export async function generateStructureWithExternalAPI(userPrompt, endpoint = null, apiKey = null, model = null) {
  const targetEndpoint = endpoint || "http://36.255.14.42:1694/v1/chat/completions";
  const targetApiKey = apiKey || "CUDA apocalypse";
  const targetModel = model || "Qwen/Qwen2.5-7B-Instruct";

  try {
    // Check if it's an OpenAI/vLLM compatible endpoint
    const isOpenAI = targetEndpoint.includes('v1/chat/completions') || targetEndpoint.includes('openai') || targetEndpoint.includes('127.0.0.1') || targetEndpoint.includes('localhost');

    if (isOpenAI) {
      const systemPrompt = `You are an expert architectural planning and Babylon.js procedural generation engine.
Output ONLY procedural Babylon.js Javascript code. No markdown. No explanations. No pseudo-code.

ENVIRONMENT:
- You have access to three global variables: 'scene' (an existing BABYLON.Scene), 'engine', and 'BABYLON'.
- Do NOT create a new Engine or Scene.
- Do NOT add a render loop (engine.runRenderLoop).
- Do NOT add window resize listeners.
- Do NOT wrap your code in a function like 'createScene'.
- Simply add meshes, lights, and materials directly to the provided 'scene'.

GOAL:
Generate a complete valid Babylon.js procedural structure (walls, slabs, materials, lift core, basement) for the requested villa.`;

      const response = await fetch(targetEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${targetApiKey}`
        },
        body: JSON.stringify({
          model: targetModel,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt }
          ],
          temperature: 0.2,
          max_tokens: 3500
        }),
      });

      if (!response.ok) {
        const errorData = await response.text();
        throw new Error(`vLLM API failed: ${response.status} - ${errorData}`);
      }

      const data = await response.json();
      const content = data?.choices?.[0]?.message?.content || '';
      
      let babylonCode = content;
      
      // 1. Extract from script tags if present
      if (content.includes("<script")) {
        const scripts = content.match(/<script[^>]*>([\s\S]*?)<\/script>/gi) || [];
        for (const script of scripts) {
          const innerCode = script.replace(/<script[^>]*>/i, "").replace(/<\/script>/i, "").trim();
          if (innerCode.length > 50) { 
            babylonCode = innerCode;
            break;
          }
        }
      }

      // 2. Aggressively strip redundant initialization that causes "trackUbosInFrame" crashes
      babylonCode = babylonCode
        // Strip function wrappers like createScene or main
        .replace(/function\s+(?:createScene|main|init)\s*\([^)]*\)\s*\{/gi, "")
        .replace(/const\s+(?:createScene|main|init)\s*=\s*(?:\([^)]*\)|[a-z]+)\s*=>\s*\{/gi, "")
        .replace(/var\s+(?:createScene|main|init)\s*=\s*function\s*\([^)]*\)\s*\{/gi, "")
        // Strip variable declarations for scene/engine/canvas to avoid shadowing the provided ones
        .replace(/(?:const|let|var)\s+canvas\s*=[^;]+;/gi, "")
        .replace(/(?:const|let|var)\s+engine\s*=[^;]+;/gi, "")
        .replace(/(?:const|let|var)\s+scene\s*=[^;]+;/gi, "")
        // Replace "new Scene" calls if they somehow survived
        .replace(/new\s+BABYLON\.Scene\([^)]+\)/gi, "scene")
        .replace(/new\s+BABYLON\.Engine\([^)]+\)/gi, "engine")
        // Remove render loops and event listeners
        .replace(/engine\.runRenderLoop[\s\S]*?\}\);?/gi, "")
        .replace(/scene\.render\(\);?/gi, "")
        .replace(/window\.addEventListener\("resize"[\s\S]*?\}\);?/gi, "")
        // Remove returns and trailing braces from stripped functions
        .replace(/return\s+scene;?/gi, "")
        .replace(/\}\s*$/g, "")
        .replace(/\}\s*;?\s*(?:createScene|main|init)\s*\([^)]*\);?\s*$/gi, "");

      // 3. Remove any remaining HTML tags
      if (babylonCode.includes("<")) {
        babylonCode = babylonCode
          .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
          .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
          .replace(/<[^>]+>/g, "")
          .trim();
      }

      // 4. Final cleanup: remove imports which don't work in new Function
      babylonCode = babylonCode.replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"];?/g, "");

      return {
        babylonCode,
        description: "Ultra-Modern Luxury 5BHK Villa",
        structureType: "villa",
        dimensions: { width: 120, height: 40, depth: 100 },
        referenceModels: [],
        materials: []
      };
    }

    // Original custom API logic
    const response = await fetch(targetEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": targetApiKey,
      },
      body: JSON.stringify({ prompt: userPrompt }),
    });

    if (!response.ok) {
      const errorData = await response.text();
      throw new Error(`External API failed: ${response.status} - ${errorData}`);
    }

    const data = await response.json();
    
    if (data.status === "success" && data.result) {
      let babylonCode = data.result.babylon_code || "";
      
      if (babylonCode && babylonCode.includes("<script")) {
        const scriptMatch = babylonCode.match(/<script[^>]*>([\s\S]*?)<\/script>/i);
        if (scriptMatch && scriptMatch[1]) {
          babylonCode = scriptMatch[1].trim();
        }
        babylonCode = babylonCode.replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"];?/g, "");
      }

      return {
        babylonCode,
        description: data.result.plan?.building?.name || "Generated Architecture",
        structureType: data.result.plan?.building?.type?.toLowerCase() || "custom",
        dimensions: { 
          width: data.result.plan?.building?.width || 30, 
          height: data.result.plan?.building?.height || 15, 
          depth: data.result.plan?.building?.depth || 25 
        },
        referenceModels: [],
        materials: []
      };
    } else {
      throw new Error("External API returned unsuccessful status or missing result");
    }
  } catch (error) {
    console.error("Structure generation error:", error);
    throw error;
  }
}

/**
 * Fallback: Generate a preloaded structure when all AI services fail
 */
export function generatePreloadedStructure(userPrompt) {
  const isVilla = /villa|luxury/i.test(userPrompt);
  const isApartment = /apartment|flat/i.test(userPrompt);
  const floors = /g\s*\+\s*(\d+)/i.exec(userPrompt)?.[1] || 1;
  const storeys = parseInt(floors) + 1;

  let babylonCode = "";
  
  // Basic Ground Floor
  babylonCode += `
    const ground = BABYLON.MeshBuilder.CreateBox("ground_floor", { width: 40, depth: 30, height: 4 }, scene);
    ground.position.y = 2;
    const groundMat = new BABYLON.StandardMaterial("groundMat", scene);
    groundMat.diffuseColor = new BABYLON.Color3(0.8, 0.8, 0.8);
    ground.material = groundMat;
  `;

  // Additional Floors
  for (let i = 1; i < storeys; i++) {
    babylonCode += `
      const floor${i} = BABYLON.MeshBuilder.CreateBox("floor_${i}", { width: 40, depth: 30, height: 4 }, scene);
      floor${i}.position.y = ${i * 4 + 2};
      const floorMat${i} = new BABYLON.StandardMaterial("floorMat${i}", scene);
      floorMat${i}.diffuseColor = new BABYLON.Color3(0.7, 0.7, 0.9);
      floor${i}.material = floorMat${i};
    `;
  }

  // Roof
  babylonCode += `
    const roof = BABYLON.MeshBuilder.CreateBox("roof", { width: 42, depth: 32, height: 1 }, scene);
    roof.position.y = ${storeys * 4 + 0.5};
  `;

  return {
    babylonCode,
    description: "Preloaded Basic Structure (Fallback)",
    structureType: isVilla ? "villa" : isApartment ? "apartment" : "house",
    dimensions: { width: 40, height: storeys * 4, depth: 30 },
    referenceModels: [],
    materials: []
  };
}

/**
 * Call Groq AI to generate BabylonJS structure code
 * Uses the library reference as context
 */
export async function generateStructureWithGroq(
  userPrompt,
  libraryContext,
  groqApiKey,
  previousSpec = null
) {
  if (!groqApiKey) {
    throw new Error("GROQ_API_KEY not configured");
  }

  const systemPrompt = `You are an expert BabylonJS architect code generator.
Your task is to generate BabylonJS code that creates 3D architectural structures.

LIBRARY REFERENCE:
${libraryContext}

Guidelines for BabylonJS code generation:
1. Generate only JavaScript code compatible with BabylonJS.
2. Use Vector3, StandardMaterial, MeshBuilder, and SceneLoader.
3. To use library models, use: BABYLON.SceneLoader.ImportMesh('', '/library/CATEGORY/', 'FILENAME', scene, (meshes) => { ... });
4. Ensure all meshes have physics impostors if requested.
5. Provide a complete, functional code snippet.
6. RETURN ONLY VALID JSON.

Response Format (JSON only):
{
  "babylonCode": "// Your BabylonJS code here",
  "description": "Description of the structure",
  "structureType": "villa|apartment|bungalow|etc",
  "dimensions": {"width": 30, "height": 15, "depth": 25},
  "referenceModels": ["category/filename.glb"],
  "materials": [{"name": "brick", "color": "#8B4513"}]
}`;

  const userMessage = `${userPrompt}${previousSpec ? `\n\nPrevious specification to refine:\n${previousSpec}` : ""}`;

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${groqApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userMessage },
        ],
        temperature: 0.2,
        max_tokens: 4096,
        response_format: { type: "json_object" }
      }),
    });

    if (!response.ok) {
      const errorData = await response.text();
      throw new Error(`External API failed: ${response.status} - ${errorData}`);
    }

    const data = await response.json();
    return JSON.parse(data.choices[0].message.content);
  } catch (error) {
    console.error("Groq generation error:", error);
    throw error;
  }
}

/**
 * Call Claude AI to generate BabylonJS structure code (Legacy/Alternative)
 */
export async function generateStructureFromPrompt(
  userPrompt,
  libraryContext,
  claudeApiKey,
  previousSpec = null
) {
  if (!claudeApiKey) {
    throw new Error("CLAUDE_API_KEY not configured");
  }

  const systemPrompt = `You are an expert BabylonJS architect code generator.
Your task is to generate BabylonJS code that creates 3D architectural structures.

LIBRARY REFERENCE:
${libraryContext}

Guidelines for BabylonJS code generation:
1. Generate only TypeScript/JavaScript code compatible with BabylonJS
2. Use Vector3, StandardMaterial, MeshBuilder, and other BabylonJS APIs
3. Create realistic architectural structures (houses, villas, apartments, etc.)
4. Include proper materials with colors and properties
5. Make code modular and well-commented
6. Optimize mesh creation for performance
7. Support physics bodies if needed
8. Return valid JSON response with the structure

Response Format (JSON only):
{
  "babylonCode": "// Your BabylonJS code here",
  "description": "Description of the structure",
  "structureType": "villa|apartment|bungalow|etc",
  "dimensions": {"width": 30, "height": 15, "depth": 25},
  "referenceModels": ["category/filename.glb"],
  "materials": [{"name": "brick", "color": "#8B4513"}]
}`;

  const userMessage = `${userPrompt}${previousSpec ? `\n\nPrevious specification to refine:\n${previousSpec}` : ""}`;

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": claudeApiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-3-5-sonnet-20241022",
        max_tokens: 4096,
        system: systemPrompt,
        messages: [{ role: "user", content: userMessage }],
      }),
    });

    if (!response.ok) {
      const errorData = await response.text();
      throw new Error(`External API failed: ${response.status} - ${errorData}`);
    }

    const data = await response.json();
    const content = data.content[0];

    if (content.type !== "text") {
      throw new Error("Unexpected response type from Claude");
    }

    const jsonMatch = content.text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("No JSON found in Claude response");
    }

    return JSON.parse(jsonMatch[0]);
  } catch (error) {
    console.error("Claude generation error:", error);
    throw error;
  }
}

/**
 * Call Groq AI as an alternative for faster inference
 * Better for simple refactoring and iteration
 */
export async function refineStructureWithGroq(
  currentStructure,
  refinementPrompt,
  groqApiKey
) {
  if (!groqApiKey) {
    throw new Error("GROQ_API_KEY not configured");
  }

  const systemPrompt = `You are an expert BabylonJS architect refiner.
You are refining an existing architectural structure based on user feedback.

Current structure:
Type: ${currentStructure.structureType}
Dimensions: ${JSON.stringify(currentStructure.dimensions)}

Guidelines:
- Preserve the working code structure
- Apply refinements incrementally
- Maintain BabylonJS compatibility
- Return ONLY valid JSON with updated babylonCode and other fields

Response Format (JSON only):
{
  "babylonCode": "// Your updated BabylonJS code",
  "description": "Updated description",
  "structureType": "villa|apartment|etc",
  "dimensions": {"width": 30, "height": 15, "depth": 25},
  "referenceModels": ["category/filename.glb"],
  "materials": [{"name": "brick", "color": "#8B4513"}]
}`;

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${groqApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "mixtral-8x7b-32768",
        messages: [
          {
            role: "system",
            content: systemPrompt,
          },
          {
            role: "user",
            content: `Please refine the structure with this request: ${refinementPrompt}`,
          },
        ],
        max_tokens: 2048,
        temperature: 0.3,
      }),
    });

    if (!response.ok) {
      const errorData = await response.text();
      throw new Error(`External API failed: ${response.status} - ${errorData}`);
    }

    const data = await response.json();
    const content = data.choices[0].message.content;

    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("No JSON found in Groq response");
    }

    return JSON.parse(jsonMatch[0]);
  } catch (error) {
    console.error("Groq refinement error:", error);
    throw error;
  }
}

/**
 * Generate BabylonJS wrapper code that sets up scene and renders
 */
export function generateBabylonSceneWrapper(babylonCode, sceneConfig) {
  return `
import * as BABYLON from "babylonjs";

export function createArchitectureScene(canvas: HTMLCanvasElement): BABYLON.Scene {
  const engine = new BABYLON.Engine(canvas, true);
  const scene = new BABYLON.Scene(engine);

  // Enable physics
  scene.enablePhysics(new BABYLON.Vector3(0, -9.81, 0), new BABYLON.CannonJSPlugin());

  // Lighting
  const light = new BABYLON.HemisphericLight("light", new BABYLON.Vector3(0, 1, 0), scene);
  light.intensity = 0.8;

  const sunLight = new BABYLON.PointLight("sunLight", new BABYLON.Vector3(50, 50, 50), scene);
  sunLight.intensity = 0.6;

  // Ground
  const ground = BABYLON.MeshBuilder.CreateGround(
    "ground",
    { width: 300, height: 300 },
    scene
  );
  const groundMaterial = new BABYLON.StandardMaterial("groundMat", scene);
  groundMaterial.diffuse = new BABYLON.Color3(0.3, 0.5, 0.3);
  ground.material = groundMaterial;
  ground.physicsImpostor = new BABYLON.PhysicsImpostor(
    ground,
    BABYLON.PhysicsImpostor.BoxImpostor,
    { mass: 0, restitution: 0.9 },
    scene
  );

  // Camera
  const camera = new BABYLON.ArcRotateCamera(
    "camera",
    Math.PI,
    Math.PI / 2.5,
    150,
    new BABYLON.Vector3(0, 25, 0),
    scene
  );
  camera.attachControl(canvas, true);

  // User-defined structure
  ${babylonCode}

  // Render loop
  engine.runRenderLoop(() => {
    scene.render();
  });

  window.addEventListener("resize", () => engine.resize());

  return scene;
}

export default createArchitectureScene;
`;
}
