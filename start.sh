#!/bin/bash
cd "$(dirname "$0")"
echo "KPSS-2026/2 Tercih Sistemi başlatılıyor: http://localhost:8765/"
open "http://localhost:8765/" 2>/dev/null || true
python3 -m http.server 8765
