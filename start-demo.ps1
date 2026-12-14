$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting GreenAlert (FastAPI :8001, Go :8080, Next.js :3000)..." -ForegroundColor Cyan

$ai = Start-Process -FilePath "$root\ai-service\.venv\Scripts\python.exe" `
  -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001" `
  -WorkingDirectory "$root\ai-service" -PassThru

$go = Start-Process -FilePath "go" `
  -ArgumentList "run", "./cmd/server" `
  -WorkingDirectory "$root\backend" -PassThru

$fe = Start-Process -FilePath "npm.cmd" `
  -ArgumentList "run", "dev" `
  -WorkingDirectory "$root\frontend" -PassThru

Write-Host "Running -> http://localhost:3000  (Press Ctrl+C or Enter to stop all services)" -ForegroundColor Green
try {
  Read-Host "Press Enter to stop all services"
} finally {
  foreach ($p in @($fe, $go, $ai)) {
    if ($p -and !$p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
  }
}

