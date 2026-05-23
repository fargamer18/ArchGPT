"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { 
  Sparkles, 
  Layout, 
  Box, 
  Edit3, 
  Download, 
  Share2, 
  Maximize2, 
  ChevronRight,
  MousePointer2,
  Trash2,
  Layers
} from "lucide-react";
import { HouseModelViewport } from "./HouseModelViewport";
import { CadWorkspace } from "./CadWorkspace";
import { buildHouseDsl } from "../lib/houseDsl";
import { buildLocalPlannerResult, type PlannerResult } from "@/lib/planner";

import { HouseDwgViewport } from "./HouseDwgViewport";

export function ModernFloorPlanGenerator() {
  const [prompt, setPrompt] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [result, setResult] = useState<PlannerResult | null>(null);
  const [viewMode, setViewMode] = useState<"2d" | "3d" | "editor">("2d");
  const [activeFloor, setActiveFloor] = useState(0);
  
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleGenerate = async () => {
    if (!prompt.trim()) return;
    setIsGenerating(true);
    
    // Simulate generation for UI feel
    setTimeout(async () => {
      try {
        // Use the imported local planner logic
        const localResult = buildLocalPlannerResult(prompt, "create", null);
        if (localResult) {
          setResult(localResult);
          setViewMode("2d");
        }
      } catch (error) {
        console.error("Generation failed", error);
      } finally {
        setIsGenerating(false);
      }
    }, 1500);
  };

  return (
    <div className="flex flex-col h-screen bg-[#050505] text-white overflow-hidden font-sans">
      {/* Header */}
      <header className="flex items-center justify-between px-8 py-4 border-b border-white/5 bg-[#0a0a0a]/80 backdrop-blur-xl z-50">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-tr from-purple-600 to-pink-500 rounded-xl flex items-center justify-center shadow-lg shadow-purple-500/20">
            <Layout className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">ArchGPT <span className="text-purple-400">AI</span></h1>
            <p className="text-[10px] text-gray-500 uppercase tracking-[0.2em] font-medium">Floor Plan Engine</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="hidden md:flex items-center gap-6 text-sm font-medium text-gray-400 mr-8">
            <a href="#" className="hover:text-white transition">Inspiration</a>
            <a href="#" className="hover:text-white transition">Templates</a>
            <a href="#" className="hover:text-white transition">Pricing</a>
          </div>
          <button className="px-5 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full text-sm font-semibold transition">
            Sign In
          </button>
          <button className="px-5 py-2 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white rounded-full text-sm font-bold shadow-lg shadow-purple-500/20 transition">
            Get Pro
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col relative overflow-hidden">
        {/* Hero / Input Section */}
        {!result && !isGenerating && (
          <div className="absolute inset-0 flex flex-col items-center justify-center px-4 z-10">
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="max-w-3xl w-full text-center space-y-8"
            >
              <h2 className="text-6xl font-extrabold tracking-tight leading-tight">
                Design your dream space <br />
                <span className="bg-gradient-to-r from-purple-400 via-pink-400 to-orange-400 bg-clip-text text-transparent">with pure imagination.</span>
              </h2>
              <p className="text-xl text-gray-400 max-w-xl mx-auto font-medium">
                Describe your house, apartment, or villa. ArchGPT&apos;s AI generates professional floor plans and 3D models in seconds.
              </p>

              <div className="relative group max-w-2xl mx-auto">
                <div className="absolute -inset-1 bg-gradient-to-r from-purple-600 to-pink-600 rounded-[32px] blur opacity-25 group-hover:opacity-50 transition duration-1000"></div>
                <div className="relative bg-[#121212] border border-white/10 rounded-[28px] p-2 flex items-center shadow-2xl">
                  <textarea
                    ref={textareaRef}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="E.g. A modern 3-bedroom villa with an open kitchen, large terrace, and a minimal aesthetic..."
                    className="flex-1 bg-transparent border-none focus:ring-0 px-6 py-4 text-lg placeholder-gray-600 resize-none h-16 outline-none"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleGenerate();
                      }
                    }}
                  />
                  <button 
                    onClick={handleGenerate}
                    className="bg-purple-600 hover:bg-purple-500 text-white px-8 py-4 rounded-2xl font-bold transition flex items-center gap-2 shadow-lg shadow-purple-500/20"
                  >
                    <Sparkles className="w-5 h-5" />
                    Generate
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap justify-center gap-3 pt-4">
                {["Minimalist Studio", "Luxury Villa", "Modern Duplex", "Farmhouse", "Tokyo Tiny House"].map(tag => (
                  <button 
                    key={tag}
                    onClick={() => setPrompt(`A ${tag.toLowerCase()}...`)}
                    className="px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/5 rounded-full text-xs font-medium text-gray-400 transition"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </motion.div>

            {/* Background elements */}
            <div className="absolute top-1/4 -left-20 w-96 h-96 bg-purple-600/10 rounded-full blur-[120px] -z-10"></div>
            <div className="absolute bottom-1/4 -right-20 w-96 h-96 bg-pink-600/10 rounded-full blur-[120px] -z-10"></div>
          </div>
        )}

        {/* Generating State */}
        <AnimatePresence>
          {isGenerating && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 flex flex-col items-center justify-center bg-[#050505] z-40"
            >
              <div className="relative w-24 h-24">
                <div className="absolute inset-0 border-4 border-purple-500/10 rounded-full"></div>
                <div className="absolute inset-0 border-4 border-t-purple-500 rounded-full animate-spin"></div>
                <div className="absolute inset-4 bg-gradient-to-tr from-purple-500 to-pink-500 rounded-full animate-pulse flex items-center justify-center">
                   <Sparkles className="w-8 h-8 text-white" />
                </div>
              </div>
              <h3 className="mt-8 text-2xl font-bold bg-gradient-to-r from-purple-400 to-pink-400 bg-clip-text text-transparent">Architecting your space...</h3>
              <p className="mt-2 text-gray-500 font-medium">Our AI is reasoning about structural integrity and spatial flow.</p>
              
              <div className="mt-12 flex gap-2">
                <div className="w-2 h-2 bg-purple-500 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                <div className="w-2 h-2 bg-purple-500 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                <div className="w-2 h-2 bg-purple-500 rounded-full animate-bounce"></div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Results Section */}
        {result && (
          <div className="flex-1 flex overflow-hidden">
            {/* Sidebar Controls */}
            <aside className="w-80 bg-[#0a0a0a] border-r border-white/5 flex flex-col z-20 shadow-2xl">
              <div className="p-6 border-b border-white/5">
                <p className="text-[10px] uppercase tracking-[0.2em] text-gray-500 font-bold mb-4">Current Project</p>
                <div className="bg-white/5 rounded-2xl p-4 border border-white/5">
                  <h4 className="font-bold text-white truncate">{result.spec.structureType || "Modern House"}</h4>
                  <p className="text-xs text-gray-500 mt-1 line-clamp-2">{result.spec.request}</p>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-8 custom-scrollbar">
                <div className="space-y-4">
                  <p className="text-[10px] uppercase tracking-[0.2em] text-gray-500 font-bold">View Settings</p>
                  <div className="grid grid-cols-3 gap-2 p-1 bg-black rounded-xl border border-white/5">
                    {[
                      { id: "2d", icon: Layout, label: "2D" },
                      { id: "3d", icon: Box, label: "3D" },
                      { id: "editor", icon: Edit3, label: "Edit" }
                    ].map((mode) => (
                      <button
                        key={mode.id}
                        onClick={() => setViewMode(mode.id as any)}
                        className={`flex flex-col items-center gap-1.5 py-3 rounded-lg transition ${viewMode === mode.id ? 'bg-white/10 text-white border border-white/10' : 'text-gray-500 hover:text-gray-300'}`}
                      >
                        <mode.icon className="w-5 h-5" />
                        <span className="text-[10px] font-bold uppercase">{mode.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] uppercase tracking-[0.2em] text-gray-500 font-bold">Floor Levels</p>
                    <button className="text-purple-400 text-[10px] font-bold hover:text-purple-300 transition">ADD FLOOR</button>
                  </div>
                  <div className="space-y-2">
                    {result.spec.floors?.map((floor, i) => (
                      <button 
                        key={i}
                        onClick={() => setActiveFloor(i)}
                        className={`w-full flex items-center justify-between p-4 rounded-2xl border transition ${activeFloor === i ? 'bg-purple-600/10 border-purple-500/30 text-white' : 'bg-white/5 border-white/5 text-gray-400 hover:bg-white/10'}`}
                      >
                        <div className="flex items-center gap-3">
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs ${activeFloor === i ? 'bg-purple-500 text-white' : 'bg-black text-gray-500'}`}>
                            {i === 0 ? 'G' : i}
                          </div>
                          <span className="text-sm font-semibold">{floor.level}</span>
                        </div>
                        <ChevronRight className={`w-4 h-4 transition ${activeFloor === i ? 'rotate-90 opacity-100' : 'opacity-0'}`} />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-4">
                  <p className="text-[10px] uppercase tracking-[0.2em] text-gray-500 font-bold">Architecture Style</p>
                  <div className="grid grid-cols-2 gap-2">
                    {["Modern", "Minimal", "Industrial", "Classic"].map(s => (
                      <button key={s} className="p-3 bg-white/5 border border-white/5 rounded-xl text-xs font-semibold text-gray-400 hover:text-white hover:border-white/20 transition">
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="p-6 border-t border-white/5 bg-black/40 space-y-3">
                <button className="w-full flex items-center justify-center gap-2 py-3 bg-white text-black rounded-xl font-bold hover:bg-gray-200 transition">
                  <Download className="w-4 h-4" />
                  Export DWG / PDF
                </button>
                <button className="w-full flex items-center justify-center gap-2 py-3 bg-white/5 border border-white/10 rounded-xl font-bold hover:bg-white/10 transition">
                  <Share2 className="w-4 h-4" />
                  Share Project
                </button>
              </div>
            </aside>

            {/* Main Preview Area */}
            <div className="flex-1 relative bg-[#050505]">
               {/* Controls Overlay */}
               <div className="absolute top-6 right-6 flex items-center gap-2 z-30">
                 <button className="p-3 bg-[#0a0a0a]/80 backdrop-blur-md border border-white/10 rounded-2xl hover:bg-white/5 transition shadow-xl">
                   <Maximize2 className="w-5 h-5 text-gray-400" />
                 </button>
                 <button className="px-6 py-3 bg-purple-600 hover:bg-purple-500 text-white rounded-2xl font-bold transition shadow-lg shadow-purple-500/20 flex items-center gap-2">
                   <Sparkles className="w-4 h-4" />
                   Refine with AI
                 </button>
               </div>

               {/* Viewport content */}
               <div className="absolute inset-0">
                 {viewMode === "3d" ? (
                   <HouseModelViewport dslSource={result.dsl} semanticIR={result.semanticIR} />
                 ) : viewMode === "editor" ? (
                   <CadWorkspace 
                     archetype={result.spec.houseConcept?.archetype || "house"} 
                     modifiers={result.spec.houseConcept?.modifiers || []}
                     plotWidthFt={result.spec.site?.plotWidthFt}
                     plotDepthFt={result.spec.site?.plotDepthFt}
                     floorIndex={activeFloor}
                     onFloorChange={setActiveFloor}
                   />
                 ) : (
                   <div className="w-full h-full flex items-center justify-center p-8">
                     <div className="max-w-4xl w-full h-full bg-[#0d0d0d] rounded-[32px] border border-white/10 overflow-hidden shadow-2xl relative">
                        {/* Placeholder for high-quality SVG/Canvas 2D View */}
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(168,85,247,0.05),transparent)] opacity-50"></div>
                        <div className="absolute inset-0 flex items-center justify-center opacity-20">
                           <div className="grid grid-cols-20 gap-4">
                             {Array.from({length: 400}).map((_, i) => (
                               <div key={i} className="w-1 h-1 bg-white/20 rounded-full"></div>
                             ))}
                           </div>
                        </div>
                        
                        {/* Render the actual 2D plan here */}
                        <div className="absolute inset-0 overflow-auto flex items-center justify-center p-12">
                           <HouseDwgViewport 
                             spec={result.spec} 
                             floors={result.spec.floors || []} 
                             activeFloorIndex={activeFloor}
                           />
                        </div>

                        {/* Interactive UI for 2D View */}
                        <div className="absolute left-6 bottom-6 flex items-center gap-3">
                           <div className="flex bg-black/60 backdrop-blur-md border border-white/10 rounded-full p-1 shadow-2xl">
                             {[
                               { id: 'select', icon: MousePointer2 },
                               { id: 'walls', icon: Layers },
                               { id: 'delete', icon: Trash2 },
                             ].map(t => (
                               <button key={t.id} className="p-3 hover:bg-white/10 rounded-full transition">
                                 <t.icon className="w-5 h-5 text-gray-400" />
                               </button>
                             ))}
                           </div>
                           <div className="px-4 py-2 bg-black/60 backdrop-blur-md border border-white/10 rounded-full text-[10px] font-bold uppercase tracking-widest text-gray-400">
                             Scale 1:100
                           </div>
                        </div>
                     </div>
                   </div>
                 )}
               </div>
            </div>
          </div>
        )}
      </main>

      {/* Floating Prompt (when result exists) */}
      {result && (
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 w-full max-w-2xl px-4 z-50">
           <div className="bg-[#121212]/90 backdrop-blur-xl border border-white/10 rounded-full p-2 flex items-center shadow-2xl">
              <input 
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ask AI to modify (e.g. 'Make the living room bigger')"
                className="flex-1 bg-transparent border-none focus:ring-0 px-6 py-3 text-sm placeholder-gray-600 outline-none"
              />
              <button 
                onClick={handleGenerate}
                className="bg-white text-black px-6 py-3 rounded-full font-bold text-sm transition hover:bg-gray-200"
              >
                Update
              </button>
           </div>
        </div>
      )}
    </div>
  );
}
