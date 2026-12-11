# Starts the backend (127.0.0.1:8000) and frontend (127.0.0.1:3000) in two windows. Localhost only.
#   powershell -ExecutionPolicy Bypass -File scripts\start.ps1
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

$ollamaUp = $false
try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 http://127.0.0.1:11434/api/version | Out-Null; $ollamaUp = $true } catch {}
if (-not $ollamaUp) {
  $exe = Join-Path $env:LOCALAPPDATA "Programs\Ollama\ollama.exe"
  if (Get-Command ollama -ErrorAction SilentlyContinue) { $exe = "ollama" }
  if ($exe -eq "ollama" -or (Test-Path $exe)) {
    Write-Host "Starting Ollama..."; Start-Process $exe -ArgumentList "serve" -WindowStyle Hidden
  } else { Write-Warning "Ollama is not running; leads will queue and AI pages will show it as unavailable." }
}

Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$Root\backend'; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$Root\frontend'; npx next start -H 127.0.0.1 -p 3000"
Write-Host "Backend:  http://127.0.0.1:8000/docs"
Write-Host "Frontend: http://127.0.0.1:3000  (sign in with ADMIN_EMAIL / ADMIN_PASSWORD from .env)"
