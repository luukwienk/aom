$ErrorActionPreference = "Stop"

Write-Host "POST http://localhost:3000/calculate with test-input.json"

curl.exe -s `
  -H "Content-Type: application/json" `
  -d "@test-input.json" `
  http://localhost:3000/calculate

Write-Host ""
