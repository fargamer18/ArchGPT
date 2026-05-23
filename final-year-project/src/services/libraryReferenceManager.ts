import fs from "fs";
import path from "path";

export interface LibraryModel {
  category: string; // apartment, bungalow, modern, villa, etc.
  filename: string;
  format: string; // GLB, OBJ
  description: string;
  estimatedDimensions?: {
    width: number;
    height: number;
    depth: number;
  };
}

export interface LibraryReference {
  models: LibraryModel[];
  categorizedModels: Record<string, LibraryModel[]>;
  contextString: string;
}

const LIBRARY_PATH = path.join(
  process.cwd(),
  "archgpt-ui/public/library"
);

const MODEL_DESCRIPTIONS: Record<string, string> = {
  apartment: "Modern apartment buildings with multiple units",
  bungalow: "Single-story residential bungalow structures",
  farmhouse: "Large farmhouse designs with open spaces",
  indian: "Indian architectural style residential homes",
  minimal: "Minimalist contemporary designs",
  modern: "Modern house designs with clean lines",
  villa: "Luxury villa structures with multiple stories",
};

const ESTIMATED_DIMENSIONS: Record<string, Record<string, object>> = {
  apartment: {
    default: { width: 30, height: 20, depth: 25 },
  },
  bungalow: {
    default: { width: 40, height: 12, depth: 35 },
  },
  farmhouse: {
    default: { width: 50, height: 15, depth: 45 },
  },
  villa: {
    default: { width: 45, height: 25, depth: 40 },
  },
  modern: {
    default: { width: 35, height: 18, depth: 30 },
  },
  minimal: {
    default: { width: 28, height: 10, depth: 25 },
  },
  indian: {
    default: { width: 38, height: 16, depth: 32 },
  },
};

export function loadLibraryReferences(): LibraryReference {
  const models: LibraryModel[] = [];
  const categorizedModels: Record<string, LibraryModel[]> = {};

  try {
    // Scan all category directories
    const categories = fs.readdirSync(LIBRARY_PATH);

    categories.forEach((category) => {
      const categoryPath = path.join(LIBRARY_PATH, category);
      const stat = fs.statSync(categoryPath);

      if (!stat.isDirectory()) return;

      categorizedModels[category] = [];

      try {
        const files = fs.readdirSync(categoryPath);

        files.forEach((file) => {
          const ext = path.extname(file).toLowerCase();
          if ([".glb", ".obj", ".mtl"].includes(ext)) {
            // Skip material files in categorization
            if (ext === ".mtl") return;

            const model: LibraryModel = {
              category,
              filename: file,
              format: ext.substring(1).toUpperCase(),
              description: `${MODEL_DESCRIPTIONS[category] || "Architectural model"} - ${file}`,
              estimatedDimensions:
                ESTIMATED_DIMENSIONS[category]?.default || {
                  width: 30,
                  height: 15,
                  depth: 25,
                },
            };

            models.push(model);
            categorizedModels[category].push(model);
          }
        });
      } catch (err) {
        console.error(`Error reading category ${category}:`, err);
      }
    });

    // Build context string for LLM
    const contextString = buildContextString(models, categorizedModels);

    return {
      models,
      categorizedModels,
      contextString,
    };
  } catch (err) {
    console.error("Error loading library references:", err);
    return {
      models: [],
      categorizedModels: {},
      contextString: "",
    };
  }
}

function buildContextString(
  models: LibraryModel[],
  categorizedModels: Record<string, LibraryModel[]>
): string {
  let context = "# AVAILABLE ARCHITECTURAL REFERENCE MODELS\n\n";

  Object.entries(categorizedModels).forEach(([category, categoryModels]) => {
    if (categoryModels.length === 0) return;

    context += `## ${category.toUpperCase()} Models (${categoryModels.length})\n`;
    context += `Description: ${MODEL_DESCRIPTIONS[category] || "Architectural model"}\n`;
    context += `Estimated dimensions: ${JSON.stringify(categoryModels[0].estimatedDimensions)}\n\n`;

    categoryModels.forEach((model) => {
      context += `- ${model.filename} (${model.format})\n`;
    });
    context += "\n";
  });

  context += "Use these models as reference for generating similar structures in BabylonJS.\n";
  context +=
    "When user requests a structure type (villa, apartment, etc.), reference the appropriate model category.\n";

  return context;
}

export function getModelsByCategory(
  category: string,
  reference: LibraryReference
): LibraryModel[] {
  return reference.categorizedModels[category] || [];
}

export function getSimilarModels(
  userPrompt: string,
  reference: LibraryReference
): LibraryModel[] {
  const keywords = userPrompt.toLowerCase();
  const categories = Object.keys(MODEL_DESCRIPTIONS);

  const matchedModels: LibraryModel[] = [];

  categories.forEach((category) => {
    if (keywords.includes(category)) {
      const models = getModelsByCategory(category, reference);
      matchedModels.push(...models);
    }
  });

  return matchedModels.slice(0, 5); // Return top 5 matches
}

export function buildReferencePromptContext(
  userPrompt: string,
  reference: LibraryReference
): string {
  const similarModels = getSimilarModels(userPrompt, reference);

  let context = reference.contextString;

  if (similarModels.length > 0) {
    context += "\n## RECOMMENDED REFERENCE MODELS FOR THIS REQUEST:\n";
    similarModels.forEach((model) => {
      context += `- ${model.category}/${model.filename}\n`;
    });
  }

  return context;
}
