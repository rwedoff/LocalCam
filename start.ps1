# Check if running as Administrator
$isAdmin = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if (-not $isAdmin) {
    # Re-run this script as Administrator
    Write-Host "Requesting administrator privileges..."
    $scriptPath = $MyInvocation.MyCommand.Path
    Start-Process powershell -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$scriptPath`"" -Verb RunAs
    exit
}

# Now running as admin
Set-Location $PSScriptRoot

try {
    # Disable Windows Firewall
    Write-Host "[FIREWALL] Disabling Windows Firewall..." -ForegroundColor Yellow
    & .\disableFirewall.ps1

    # Enable Mobile Hotspot
    Write-Host "[HOTSPOT] Enabling Mobile Hotspot..." -ForegroundColor Yellow
    & .\enableHotspot.ps1

    # Start the server
    Write-Host "[SERVER] Starting LocalCam Server with admin privileges..." -ForegroundColor Green
    npm start
} finally {
    # On exit (even if Ctrl+C), re-enable firewall
    Write-Host "`n[FIREWALL] Re-enabling Windows Firewall..." -ForegroundColor Yellow
    & .\enableFirewall.ps1
}


