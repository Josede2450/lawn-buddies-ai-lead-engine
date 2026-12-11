# Lawn Buddies AI Lead Engine - one-time setup for Windows (PowerShell 5.1+).
# Free and local only: Python packages, npm packages and Ollama models. No paid services, no API keys.
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

function Step($t) { Write-Host "`n==> $t" -ForegroundColor Green }
function Find-Ollama {
  $cmd = Get-Command ollama -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $local = Join-Path $env:LOCALAPPDATA "Programs\Ollama\ollama.exe"
  if (Test-Path $local) { return $local }
  return $null
}
function New-Secret([int]$bytes) {
  $b = New-Object byte[] $bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  return ([Convert]::ToBase64String($b) -replace '[+/=]', '')
}

Step "Checking prerequisites"
$py = Get-Command python -ErrorAction SilentlyContinue
if (-not $py) { throw "Python 3.11+ is required (https://www.python.org/downloads/)." }
python -c "import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)"
if ($LASTEXITCODE -ne 0) { throw "Python 3.11+ is required." }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Node.js 20+ is required (https://nodejs.org/)." }
$ollama = Find-Ollama
if (-not $ollama) { Write-Warning "Ollama not found. Install it free from https://ollama.com/download, then re-run this script. The app runs without it, but AI processing will report 'unavailable'." }

Step "Creating .env with generated secrets (kept local, never committed)"
if (-not (Test-Path .env)) {
  $jwt = New-Secret 48
  $pw = (New-Secret 24).Substring(0, 16)  # 32 characters before stripping + / =, so 16 always remain
  (Get-Content .env.example) -replace '^JWT_SECRET=.*', "JWT_SECRET=$jwt" -replace '^ADMIN_PASSWORD=.*', "ADMIN_PASSWORD=$pw" |
    Set-Content -Encoding ascii .env
  Write-Host "Created .env. Demo admin: admin@example.com / $pw  (also stored in .env)" -ForegroundColor Yellow
} else {
  Write-Host ".env already exists - keeping it."
}

Step "Backend: virtual environment and pinned dependencies"
Set-Location backend
if (-not (Test-Path .venv)) { python -m venv .venv }
& .\.venv\Scripts\python.exe -m pip install --disable-pip-version-check -q -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw "pip install failed" }

Step "Database and demo admin"
& .\.venv\Scripts\python.exe -m scripts.manage init-db
& .\.venv\Scripts\python.exe -m scripts.manage create-admin --email admin@example.com --name "Demo Admin"
Set-Location $Root

Step "Frontend: npm dependencies and production build"
Set-Location frontend
npm ci --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw "npm ci failed" }
npm run build
if ($LASTEXITCODE -ne 0) { throw "frontend build failed" }
Set-Location $Root

if ($ollama) {
  Step "Local AI models (free, downloaded once by Ollama: ~4.7 GB + ~1.9 GB + ~0.3 GB)"
  & $ollama pull qwen2.5:7b
  & $ollama pull nomic-embed-text
  if ($env:SKIP_FALLBACK_MODEL -ne "1") { & $ollama pull qwen2.5:3b }
  Step "Knowledge base vector index"
  Set-Location backend
  & .\.venv\Scripts\python.exe -m scripts.manage build-index
  Set-Location $Root
} else {
  Write-Warning "Skipped model download and knowledge index (no Ollama). Re-run setup after installing Ollama."
}

Step "Done. Start the app with:  powershell -ExecutionPolicy Bypass -File scripts\start.ps1"
