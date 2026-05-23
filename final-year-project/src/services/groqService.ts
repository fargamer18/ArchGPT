import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

export interface GroqGeneratedStructure {
  babylonCode: string;
  description: string;
  structureType: string;
  dimensions: {
    width: number;
    height: number;
    depth: number;
  };
  referenceModels: string[];
  materials: Array<{ name: string; color: string; texture?: string }>;
}

export async function generateStructureWithGroq(
  userPrompt: string,
  libraryContext: string,
  previousSpec?: string
): Promise<GroqGeneratedStructure> {
  const systemPrompt = `You are an expert BabylonJS architect generator. 
You have access to a library of architectural reference models and must generate BabylonJS code that creates structures matching user requests.

LIBRARY CONTEXT:
${libraryContext}

Your task:
1. Analyze the user prompt
2. Select relevant reference models from the library
3. Generate optimized BabylonJS code to create the requested structure
4. Return JSON with babylonCode, description, structureType, dimensions, referenceModels, and materials

BabylonJS Code Guidelines:
- Use Vector3 for positions and scaling
- Use StandardMaterial or PBRMaterial for materials
- Import necessary components at the top
- Optimize meshes with provided examples
- Include collision shapes and physics if requested
- Support multiple materials and textures

Return ONLY valid JSON, no markdown or explanations.`;

  const messages: Anthropic.MessageParam[] = [
    {
      role: "user",
      content: `${userPrompt}${previousSpec ? `\n\nPrevious specification:\n${previousSpec}` : ""}`,
    },
  ];

  try {
    const response = await client.messages.create({
      model: "claude-3-5-sonnet-20241022",
      max_tokens: 4096,
      system: systemPrompt,
      messages,
    });

    const content = response.content[0];
    if (content.type !== "text") {
      throw new Error("Unexpected response type from Claude");
    }

    // Parse JSON from response
    const jsonMatch = content.text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("No JSON found in response");
    }

    return JSON.parse(jsonMatch[0]);
  } catch (error) {
    console.error("Groq generation error:", error);
    throw error;
  }
}

export async function refineStructureWithGroq(
  currentStructure: GroqGeneratedStructure,
  refinementPrompt: string
): Promise<GroqGeneratedStructure> {
  const systemPrompt = `You are an expert BabylonJS architect refiner.
You are refining an existing structure based on user feedback.

Current structure code:
${currentStructure.babylonCode}

Guidelines:
- Preserve working code structure
- Apply refinements incrementally
- Return ONLY valid JSON with updated babylonCode and other fields`;

  const messages: Anthropic.MessageParam[] = [
    {
      role: "user",
      content: `Please refine the structure with this request: ${refinementPrompt}`,
    },
  ];

  try {
    const response = await client.messages.create({
      model: "claude-3-5-sonnet-20241022",
      max_tokens: 4096,
      system: systemPrompt,
      messages,
    });

    const content = response.content[0];
    if (content.type !== "text") {
      throw new Error("Unexpected response type from Claude");
    }

    const jsonMatch = content.text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("No JSON found in response");
    }

    return JSON.parse(jsonMatch[0]);
  } catch (error) {
    console.error("Groq refinement error:", error);
    throw error;
  }
}
