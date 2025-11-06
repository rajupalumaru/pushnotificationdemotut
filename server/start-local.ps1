# PowerShell script to start server with Firebase credentials
$env:GOOGLE_APPLICATION_CREDENTIALS = "$PSScriptRoot\service-account-key.json"
Write-Host "GOOGLE_APPLICATION_CREDENTIALS set to: $env:GOOGLE_APPLICATION_CREDENTIALS" -ForegroundColor Green
Write-Host "Starting server..." -ForegroundColor Yellow
npm start

