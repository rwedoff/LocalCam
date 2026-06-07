Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]

Function Set-HotspotStatus ($Enable) {
    $tetheringManager = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager, Windows.Networking.NetworkOperators, ContentType=WindowsRuntime]::CreateFromConnectionProfile(($connectionProfile = [Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType=WindowsRuntime]::GetInternetConnectionProfile()))
    
    if ($tetheringManager -eq $null) {
        # Fallback if no active internet profile is found to grab a default manager instance
        $connectionProfiles = [Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType=WindowsRuntime]::GetConnectionProfiles()
        if ($connectionProfiles.Count -gt 0) {
            $tetheringManager = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager, Windows.Networking.NetworkOperators, ContentType=WindowsRuntime]::CreateFromConnectionProfile($connectionProfiles[0])
        }
    }

    if ($tetheringManager) {
        if ($Enable) {
            Write-Output "Forcing Mobile Hotspot ON..."
            $asTask = $asTaskGeneric.MakeGenericMethod([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult])
            $task = $asTask.Invoke($null, @($tetheringManager.StartTetheringAsync()))
            
            # Wait with a 5-second timeout
            $task.Wait(5000) | Out-Null
            
            if ($task.IsCompleted) {
                Write-Output "Mobile Hotspot started successfully."
            } else {
                Write-Output "Mobile Hotspot startup timed out (but may still be starting)."
            }
        } else {
            Write-Output "Turning Mobile Hotspot OFF..."
            $asTask = $asTaskGeneric.MakeGenericMethod([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult])
            $task = $asTask.Invoke($null, @($tetheringManager.StopTetheringAsync()))
            
            # Wait with a 5-second timeout
            $task.Wait(5000) | Out-Null
            
            if ($task.IsCompleted) {
                Write-Output "Mobile Hotspot stopped successfully."
            } else {
                Write-Output "Mobile Hotspot shutdown timed out (but may still be stopping)."
            }
        }
    } else {
        Write-Error "Could not initialize Hotspot manager. Ensure your Wi-Fi card is enabled."
    }
}

# Run the function to force it on
Set-HotspotStatus -Enable $true
