Write-Host "=== RepoPilot AI Full Verification ==="
Push-Location backend
python -m pytest -v
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
ruff check app tests
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Pop-Location

Push-Location frontend
npm run typecheck
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run lint
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm test
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Pop-Location
Write-Host "All checks passed."
