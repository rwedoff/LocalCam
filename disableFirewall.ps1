# Open a firewall port for LocalCam to allow incoming connections on port 3000
New-NetFirewallRule -DisplayName "LocalCam Open Port 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Profile Any -Action Allow -Enabled True
Write-Output "Windows Firewall now allows incoming connections on port 3000 for all profiles."
