import { GoogleGenerativeAI } from "@google/generative-ai";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const { prompt } = await req.json();
    const apiKey = process.env.GEMINI_API_KEY || "";
    
    console.log("[API] API Key present:", !!apiKey);

    const systemPrompt = `
      You are an Expert Architectural Design Engine. 
      Your task is to convert a user's house request into a structured Semantic Intermediate Representation (IR).
      
      CRITICAL: You must output ONLY valid JSON.
      
      SCHEMA:
      {
        "styleContext": "string",
        "plot": { "width": number, "depth": number },
        "nodes": [
          { 
            "id": "string", 
            "type": "room|core|opening", 
            "level": number, 
            "dimensions": { "w": number, "h": number, "d": number },
            "name": "string",
            "tags": ["private", "public", "service"],
            "parentId": "string"
          }
        ],
        "intendedAdjacencies": [ ["id1", "id2"] ]
      }
      
      ARCHITECTURAL REQUIREMENTS:
      1. BHK Distribution: For X BHK, distribute bedrooms across Ground (level 1) and Upper Floors (level 2+). 
      2. Levels: level 0 = Basement (if requested), level 1 = Ground Floor, level 2 = First Floor.
      3. Logic: Place Social/Public rooms on level 1. Place Private suites on level 2+. Place Parking/Storage on level 0.
      4. Plot: Extract plot size (e.g., 80x100) and put in "plot" object.
    `;

    const url = `https://generativelanguage.googleapis.com/v1/models/gemini-1.5-flash:generateContent?key=${apiKey}`;

    let ir: any = null;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${systemPrompt}\n\nUser request: ${prompt}` }] }],
          generationConfig: { 
            response_mime_type: "application/json",
            temperature: 0.7
          }
        })
      });

      const data = await response.json();
      if (!response.ok) {
        console.error("[API] Google API Error (Falling back):", data.error?.message);
        ir = generateFallbackIR(prompt);
      } else {
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
        ir = JSON.parse(text);
      }
    } catch (e) {
      console.error("[API] Fetch error (Falling back):", e);
      ir = generateFallbackIR(prompt);
    }

    return NextResponse.json(ir);
    } catch (error: any) {
    console.error("Critical API Failure:", error);
    return NextResponse.json({ error: "System overload" }, { status: 500 });
    }
    }

    /** 🚨 LEVEL 23.2: API-Level Robustness Fallback */
    function generateFallbackIR(prompt: string) {
    const isLuxury = prompt.toLowerCase().includes("villa") || prompt.toLowerCase().includes("luxury");
    const bhkMatch = prompt.match(/(\d+)\s*bhk/i);
    const bhkCount = bhkMatch ? parseInt(bhkMatch[1]) : 3;

    const nodes = [
    { id: "core", type: "core", level: 1, dimensions: { w: 10, h: 10, d: 10 }, name: "Vertical Core", tags: ["service"] },
    { id: "living", type: "room", level: 1, dimensions: { w: isLuxury ? 24 : 18, h: 12, d: isLuxury ? 20 : 16 }, name: "Social Heart", tags: ["public"] },
    { id: "kitchen", type: "room", level: 1, dimensions: { w: 12, h: 10, d: 12 }, name: "Gourmet Kitchen", tags: ["service"], parentId: "living" }
    ];

    // Distribute BHKs across levels
    for (let i = 0; i < bhkCount; i++) {
    const level = i < 2 ? 1 : 2; // 2 on Ground, rest on Upper
    nodes.push({
      id: `bed${i+1}`,
      type: "room",
      level,
      dimensions: { w: 16, h: 10, d: 14 },
      name: i === 0 ? "Master Suite" : `Suite ${i+1}`,
      tags: ["private"],
      parentId: i < 2 ? "living" : `core`
    });
    }

    return {
    styleContext: "modern-villa",
    plot: { width: 80, depth: 100 },
    nodes,
    intendedAdjacencies: [["living", "kitchen"], ["living", "core"]]
    };
    }

