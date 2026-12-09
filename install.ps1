# Voizy installer for Windows 10 and 11 (64-bit).
# PowerShell:      irm https://raw.githubusercontent.com/tanzeeldevAi/voizy/main/install.ps1 | iex
# Command Prompt:  powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/tanzeeldevAi/voizy/main/install.ps1 | iex"
# Running it again updates Voizy to the newest version. No admin rights needed.

& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'      # the progress bar makes downloads very slow in Windows PowerShell
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

  $repo = 'tanzeeldevAi/voizy'
  if ([Environment]::OSVersion.Version.Major -lt 10 -or -not [Environment]::Is64BitOperatingSystem) {
    Write-Host 'Voizy needs 64-bit Windows 10 or 11.' -ForegroundColor Red
    return
  }

  $dest = Join-Path $env:LOCALAPPDATA 'Programs\Voizy'
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('voizy-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $tmp | Out-Null
  try {
    Write-Host 'Downloading Voizy for Windows...'
    Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/$repo/releases/latest/download/Voizy-windows-x64.zip" -OutFile "$tmp\voizy.zip"
    Expand-Archive -Path "$tmp\voizy.zip" -DestinationPath "$tmp\app" -Force
    if (-not (Test-Path "$tmp\app\Voizy\Voizy.exe")) { throw 'The download was not complete. Please run the command again.' }

    # Close a running Voizy before replacing it.
    Get-Process -Name Voizy -ErrorAction SilentlyContinue | Stop-Process -Force
    Start-Sleep -Seconds 1

    if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
    New-Item -ItemType Directory -Path (Split-Path $dest) -Force | Out-Null
    Move-Item "$tmp\app\Voizy" $dest

    # Start menu entry, so Voizy can be found by searching for it.
    $shell = New-Object -ComObject WScript.Shell
    $link = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Programs')) 'Voizy.lnk'))
    $link.TargetPath = "$dest\Voizy.exe"
    $link.WorkingDirectory = $dest
    $link.Save()
  } catch {
    Write-Host ("Voizy could not be installed: " + $_.Exception.Message) -ForegroundColor Red
    return
  } finally {
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  }

  Write-Host ''
  Write-Host "Voizy is installed in $dest." -ForegroundColor Green
  Write-Host 'It starts now: look for the wave icon near the clock.'
  Write-Host 'Press Ctrl + Alt + Space anywhere to talk.'
  Start-Process "$dest\Voizy.exe"
}
