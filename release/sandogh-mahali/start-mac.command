#!/bin/bash
# Sandogh local server (macOS/Linux) - opens the app in your browser
cd "$(dirname "$0")"
echo "Sandogh is running at: http://localhost:8080/Sandogh/"
( sleep 1; open "http://localhost:8080/Sandogh/" 2>/dev/null || xdg-open "http://localhost:8080/Sandogh/" ) &
python3 -m http.server 8080
