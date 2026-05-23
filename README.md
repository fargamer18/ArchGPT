# ArchGPT - AI-Powered 3D Architectural Design System

![ArchGPT](/assets/badge.svg)

**ArchGPT** is an innovative, AI-powered domain-specific language (DSL) platform that combines architectural design with 3D CAD capabilities and advanced physics simulation. Build stunning architectural models with simple text commands, powered by Google's Generative AI.

---

## 🎯 Features

### 🤖 AI-Powered Design
- **Natural Language Processing**: Describe architectural concepts in plain English
- **Generative AI Integration**: Powered by Google's Gemini AI for intelligent design suggestions
- **Smart Parser**: Converts architectural descriptions into 3D models automatically

### 🏗️ Professional CAD Tools
- **30+ Realistic Materials**: Wood, brick, stone, metal, glass, concrete, and more
- **Transform Operations**: Move, rotate, scale, mirror, and duplicate objects
- **Boolean Operations**: Union and subtraction for complex geometries
- **Object Management**: Group/ungroup, selection, visibility control, and locking
- **Full Undo/Redo**: Up to 100 states of operation history

### 📐 3D Visualization
- **Babylon.js Engine**: High-performance 3D rendering
- **Real-time Physics Simulation**: Earthquake and dynamic effects
- **Interactive Controls**: Click-to-select objects and manipulate in real-time
- **Professional Materials**: PBR (Physically-Based Rendering) support

### 📝 Domain-Specific Language
- **Intuitive Syntax**: Easy-to-learn commands for complex operations
- **Backward Compatible**: Works with existing DSL syntax
- **Extensible Design**: Add custom commands and operations
- **20+ Built-in Commands**: Covers all major architectural operations

### 🎨 Interactive UI
- **Professional Control Panel**: Right-side panel with organized tools
- **Real-time Feedback**: Instant visualization of changes
- **Material Library**: Easy-to-use material selector with categories
- **Scene Management**: Camera reset, debug layer, and viewport controls

---

## 🚀 Quick Start

### Installation

```bash
# Clone the repository
git clone https://github.com/fargamer18/ArchGPT.git
cd ArchGPT

# Navigate to the main project
cd final-year-project

# Install dependencies
npm install
```

### Running the Application

```bash
# Build TypeScript
npm run build

# Start the development server
npm start

# The application will be available at http://localhost:8080
```

### Basic Usage

1. **Open the Application**: Navigate to `http://localhost:8080` in your web browser
2. **Select Objects**: Click on 3D objects in the viewport to select them
3. **Use the Control Panel**:
   - Apply materials from the dropdown
   - Transform objects using move, rotate, scale controls
   - Perform CAD operations (duplicate, mirror, delete)
   - Control physics simulations

### DSL Examples

#### Creating and Transforming Objects

```dsl
# Create a simple house
create House {
    width: 10,
    height: 6,
    depth: 12,
    material: "marble"
}

# Transform operations
move House to 2, 0, 0
rotate House by 0, 0, 45
scale House to 1.5, 1.5, 1.5
mirror House x

# Duplicate for pattern
duplicate House
move House to 5, 0, 0
```

#### Applying Materials

```dsl
# Create a wall
create Wall { width: 5, height: 3, depth: 0.2 }

# Apply a material
applyMaterial { material: "redBrick" }

# Create columns with concrete
create Column { width: 0.5, height: 4, depth: 0.5 }
applyMaterial { material: "concrete" }
```

#### Complex Designs

```dsl
# Building with multiple elements
create Foundation { width: 20, height: 1, depth: 15 }
applyMaterial { material: "concrete" }

create MainWall { width: 20, height: 4, depth: 0.3 }
move MainWall to 0, 1, 0
applyMaterial { material: "redBrick" }

create Roof { width: 22, height: 0.5, depth: 17 }
move Roof to 0, 5, 0
applyMaterial { material: "asphaltRoof" }
```

---

## 📚 Material Library

### Available Materials (30+)

#### Wood
- Oak, Walnut, Pine, Mahogany

#### Brick & Stone
- Red Brick, White Brick, Marble, Granite, Limestone, Slate, Sandstone, Basalt

#### Concrete
- Standard, Light, Polished

#### Metal
- Steel, Stainless Steel, Copper, Aluminum, Brass

#### Glass
- Clear, Frosted, Tinted

#### Paint & Plaster
- White, Beige, Gray, Blue, Green, Red, Yellow, Brown

#### Ceramic
- Tile, White Tile, Terracotta

#### Roofing
- Asphalt, Metal, Tile

Each material includes realistic properties:
- **Color**: RGB values
- **Roughness**: Surface finish (0-1)
- **Metallic**: Metallic properties (0-1)
- **Transparency**: Opacity level (0-1)
- **Reflectivity**: Reflection properties

---

## 🛠️ CAD Operations

### Transform Operations

| Operation | Syntax | Example |
|-----------|--------|---------|
| **Move** | `move [Object] to X, Y, Z` | `move Wall to 5, 2, 0` |
| **Rotate** | `rotate [Object] by X, Y, Z` | `rotate Beam by 0, 0, 45` |
| **Scale** | `scale [Object] to X, Y, Z` | `scale Wall to 1.5, 1, 1` |
| **Mirror** | `mirror [Object] [axis]` | `mirror Wall x` |
| **Duplicate** | `duplicate [Object]` | `duplicate Column` |
| **Delete** | `delete [Object]` | `delete TempWall` |

### Advanced Operations

| Operation | Purpose |
|-----------|---------|
| **Union** | Combine multiple objects into one |
| **Subtract** | Boolean subtraction (CSG) |
| **Align** | Line up objects (left, right, center, top, bottom) |
| **Group/Ungroup** | Organize objects hierarchically |

### Workflow Features

| Feature | Description |
|---------|-------------|
| **Selection** | Multi-object selection with visual feedback |
| **Visibility** | Hide/show objects without deleting |
| **Locking** | Prevent accidental editing of objects |
| **Undo/Redo** | Full history with 100 states |
| **Material Application** | Apply to single or multiple objects |

---

## 📁 Project Structure

```
ArchGPT/
├── final-year-project/          # Main application
│   ├── src/
│   │   ├── core/
│   │   │   ├── dsl.ts           # DSL core logic
│   │   │   ├── parser.ts        # DSL parser
│   │   │   └── types.ts         # TypeScript types
│   │   ├── models/
│   │   │   ├── materials.ts     # Material library (30+ materials)
│   │   │   ├── cadTools.ts      # CAD operations
│   │   │   └── shapes.ts        # 3D shapes
│   │   └── utils/
│   ├── server.mjs               # Development server
│   ├── index.html               # Main HTML interface
│   ├── style.css                # Styling
│   ├── script.js                # Client-side logic
│   ├── package.json             # Dependencies
│   └── tsconfig.json            # TypeScript config
├── archgpt-ui/                  # Next.js React UI (optional)
├── doc-buffer/                  # Document processing service
├── examples/                    # Example DSL files
│   ├── advanced-materials.dsl   # Material showcase
│   └── cad-operations.dsl       # Transform examples
├── MATERIALS_AND_CAD_TOOLS.md   # Full documentation
├── IMPLEMENTATION_SUMMARY.md    # Feature summary
└── README.md                    # This file
```

---

## 🔧 Technology Stack

### Core Technologies
- **TypeScript**: Type-safe development
- **Babylon.js 5.0**: 3D graphics engine
- **Three.js 0.130**: Alternative 3D library
- **Node.js**: Backend server

### AI & APIs
- **Google Generative AI**: Gemini AI integration
- **Express.js**: HTTP server framework

### Frontend
- **HTML5**: Markup
- **CSS3**: Styling with modern features
- **Vanilla JavaScript**: Client logic

### Optional Frontend
- **Next.js 15.5.6**: React framework (archgpt-ui)
- **React 19.1.0**: UI library
- **Tailwind CSS 4**: Utility-first CSS
- **Framer Motion 12.23**: Animation library

### Development Tools
- **Jest**: Testing framework
- **TypeScript 4.0**: Type checking
- **Vite/Turbopack**: Build optimization

---

## 📖 Usage Guide

### Starting Your First Design

1. **Open the Application**
   ```
   npm start
   → http://localhost:8080
   ```

2. **Create Objects**
   - Use the DSL input or click "Create Object"
   - Define dimensions and material

3. **Transform Objects**
   - Select an object by clicking it
   - Use the right panel controls to transform
   - Apply materials from the dropdown

4. **Advanced Operations**
   - Duplicate objects for patterns
   - Mirror for symmetrical designs
   - Group related objects
   - Save your work as DSL files

### Loading Example Files

```bash
# Navigate to examples folder
cd examples

# View available examples
ls *.dsl

# Load examples in the application through the UI
```

### Custom DSL Files

Create a `.dsl` file with your commands:

```dsl
# my-design.dsl
create Foundation { width: 20, height: 1, depth: 15 }
applyMaterial { material: "concrete" }

create MainStructure { width: 20, height: 4, depth: 0.3 }
move MainStructure to 0, 1, 0
applyMaterial { material: "redBrick" }

duplicate MainStructure
move MainStructure to 0, 5, 0
```

Load this file in the application and it will generate the 3D model.

---

## 🎓 Learning Resources

### Documentation Files
- **MATERIALS_AND_CAD_TOOLS.md**: Complete reference guide
- **IMPLEMENTATION_SUMMARY.md**: Feature details and usage examples
- **BANGALORE_30x40_GUIDE.md**: Real-world architectural example
- **ARCHGPT_WIKI.md**: Extended wiki and FAQ

### Example Projects
- `examples/advanced-materials.dsl`: Material library showcase
- `examples/cad-operations.dsl`: Transform operations demo

### Keyboard Shortcuts
- **Click Object**: Select for transformation
- **Right Panel**: All main controls
- **Material Dropdown**: Quick material selection

---

## 🤝 Contributing

We welcome contributions! Here's how you can help:

1. **Fork the Repository**
2. **Create a Feature Branch**: `git checkout -b feature/YourFeature`
3. **Make Your Changes**: Add new features or improvements
4. **Commit Your Changes**: `git commit -m "Add YourFeature"`
5. **Push to Branch**: `git push origin feature/YourFeature`
6. **Submit a Pull Request**

---

## 📋 Testing

Run the test suite:

```bash
# Run all tests
npm test

# Run specific test file
npm test -- src/core/parser.test.ts

# Run with coverage
npm test -- --coverage
```

### Test Coverage
- ✅ DSL Parser (8 tests)
- ✅ CAD Operations
- ✅ Material System
- ✅ Physics Simulation

---

## 🐛 Troubleshooting

### Server Won't Start
```bash
# Check if port 8080 is in use
lsof -i :8080

# Try a different port
npm start -- --port 3000
```

### Materials Not Appearing
- Ensure Babylon.js is properly loaded
- Check browser console for errors
- Verify material names are spelled correctly (case-insensitive)

### Objects Not Rendering
- Check that dimensions are positive
- Verify material exists in library
- Try resetting the camera with "Reset Camera" button

### DSL Syntax Errors
- Check for missing braces `{ }`
- Ensure numeric values for coordinates
- Verify object names are previously created

---

## 📝 License

This project is licensed under the MIT License - see the LICENSE file for details.

---

## 👥 Authors

- **fargamer18** - Lead Developer
- Contributors welcome!

---

## 🙏 Acknowledgments

- **Google Generative AI**: For AI capabilities
- **Babylon.js**: For excellent 3D graphics
- **Three.js**: For 3D rendering support
- **Open Source Community**: For amazing libraries and tools

---

## 📞 Support & Contact

- **Issues**: Report bugs on [GitHub Issues](https://github.com/fargamer18/ArchGPT/issues)
- **Discussions**: Join [GitHub Discussions](https://github.com/fargamer18/ArchGPT/discussions)
- **Email**: Contact via GitHub profile

---

## 🗺️ Roadmap

### Upcoming Features
- [ ] Advanced roof generation
- [ ] Window and door libraries
- [ ] Real-time collaboration
- [ ] Export to standard CAD formats (DWG, DXF, STEP)
- [ ] AI-powered design suggestions
- [ ] Mobile app support
- [ ] Plugin system for custom materials

### In Development
- [ ] Enhanced UI with Tauri
- [ ] More material options (100+)
- [ ] Advanced physics simulation
- [ ] Real architectural standards integration

---

## 📊 Statistics

- **Materials Available**: 30+
- **CAD Operations**: 15+
- **Built-in Shapes**: 10+
- **Code Size**: 1500+ lines (new features)
- **Documentation**: 4 comprehensive guides
- **Example Files**: 2 complete DSL demos

---

**Happy Building! 🏗️✨**

For the latest updates, visit [ArchGPT on GitHub](https://github.com/fargamer18/ArchGPT)
