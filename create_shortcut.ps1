$ws = New-Object -ComObject WScript.Shell
$s = $ws.CreateShortcut("$env:USERPROFILE\Desktop\Mieterübersicht.lnk")
$s.TargetPath = "$env:USERPROFILE\eigene Claude Projekte\Mieterübersicht pflegen\Mieterübersicht starten.bat"
$s.WorkingDirectory = "$env:USERPROFILE\eigene Claude Projekte\Mieterübersicht pflegen"
$s.Description = "Mieterübersicht starten"
$s.Save()
Write-Host "Verknüpfung erstellt!"
