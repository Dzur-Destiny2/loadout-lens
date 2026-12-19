# Registers Loadout Lens with the DIM API for one site address and saves the key.
# DIM ties each key to the address (origin) it is used from, so each site needs its own key.
#   Local:      .\dimapi.ps1
#   Hosted:     .\dimapi.ps1 -Origin https://your-site.example -AppId loadoutlens-prod -Print
# -Print shows the key once instead of saving it to .env (copy it into the host's settings).
param(
    [string]$Origin = 'https://localhost:5173',
    [string]$AppId = 'loadoutlens-dev',
    [switch]$Print
)
Set-Location $PSScriptRoot
$lines = Get-Content .env
$bungieKey = (($lines | Where-Object { $_ -match '^BUNGIE_API_KEY=' }) -split '=', 2)[1].Trim()
$body = @{ id = $AppId; bungieApiKey = $bungieKey; origin = $Origin } | ConvertTo-Json
$resp = Invoke-RestMethod -Method Post -Uri 'https://api.destinyitemmanager.com/new_app' -ContentType 'application/json' -Body $body

# DIM nests the key under "app"; fall back to the top level just in case.
$dimKey = $resp.app.dimApiKey
if (-not $dimKey) { $dimKey = $resp.dimApiKey }

if (-not $dimKey) {
    "No key found. Fields DIM returned (names only): $($resp.PSObject.Properties.Name -join ', ')"
    if ($resp.app) { "Fields under app: $($resp.app.PSObject.Properties.Name -join ', ')" }
    exit 1
}

if ($Print) {
    "DIM key for ${Origin}: $dimKey"
    "Paste it into the host's DIM_API_KEY setting. It is not saved anywhere."
    exit 0
}
if ($lines -match '^DIM_API_KEY=') { $lines = $lines -replace '^DIM_API_KEY=.*', "DIM_API_KEY=$dimKey" } else { $lines += "DIM_API_KEY=$dimKey" }
$lines | Set-Content .env
"DIM key saved: True"
