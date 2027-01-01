# Script de inicio automático para Windows (LLAMBAYEC EXPRESS)
Write-Host "=== Iniciando LLAMBAYEC EXPRESS ===" -ForegroundColor Cyan

$root = Split-Path -Parent $MyInvocation.MyCommand.Path

# Backend Flask en puerto 5000
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\backend'; python app.py"

Start-Sleep -Seconds 2

# Frontend Vite en puerto 5173
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\frontend'; npm run dev"

Write-Host "Backend API:  http://localhost:5000/api/health" -ForegroundColor Green
Write-Host "Frontend 3D:  http://localhost:5173" -ForegroundColor Green
Write-Host "Cuentas iniciales:" -ForegroundColor Yellow
Write-Host "  Admin:   admin@llambayecexpress.pe / Admin2026!" -ForegroundColor White
Write-Host "  Cliente: cliente@llambayecexpress.pe / Cliente2026!" -ForegroundColor White
