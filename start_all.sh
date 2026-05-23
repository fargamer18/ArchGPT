#!/bin/bash

# Start Backend Server (Port 3010)
echo "Starting Backend Server..."
cd final-year-project && node server.mjs &

# Start Frontend UI (Port 3000)
echo "Starting Frontend UI..."
cd ../archgpt-ui && npm run dev &

# Start Doc Buffer Service
echo "Starting Doc Buffer Service..."
cd ../doc-buffer && npm run dev &

echo "All services started in background."
echo "UI: http://localhost:3000"
echo "Backend: http://localhost:3010"
wait
