# Remove the firewall rule that allows incoming connections on port 3000
Remove-NetFirewallRule -DisplayName "LocalCam Open Port 3000"
Write-Output "Windows Firewall has been successfully restored."
