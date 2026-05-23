@echo off
echo Starting ArchGPT Full Stack Services...

:: 1. Start Backend Server (Port 3010)
echo Starting Backend Server on port 3010...
start "ArchGPT Backend" /D "final-year-project" cmd /k "node server.mjs"

:: 2. Start Frontend UI (Port 3000)
echo Starting Frontend UI on port 3000...
start "ArchGPT UI" /D "archgpt-ui" cmd /k "npm run dev"

:: 3. Start Doc Buffer Service
echo Starting Doc Buffer Service...
start "Doc Buffer" /D "doc-buffer" cmd /k "npm run dev"

echo.
echo All services are starting in separate windows.
echo - UI: http://localhost:3000
echo - Backend: http://localhost:3010 (Authenticated with HPC)
echo.
pause
