# Makes this Windows computer an Orrery node. orrerynode.com/run tells what that is; this file is all it takes.
#
#   irm https://orrerynode.com/join.ps1 | iex
#
# It says each thing before it does it, and does only what is missing here:
#   1. Ollama, which runs the model, unless something on this computer serves one already
#   2. Node.js, which runs the node; both come from winget, the installer Windows brings along
#   3. npx -y orrery-node join
& {
  $ErrorActionPreference = 'Stop'

  # The ports orrery-node looks at: Ollama, vLLM, llama.cpp, LM Studio, SGLang.
  function Test-Serves {
    foreach ($port in 11434, 8000, 8080, 1234, 30000) {
      $c = New-Object Net.Sockets.TcpClient
      try {
        if ($c.ConnectAsync('127.0.0.1', $port).Wait(400)) {
          $null = Invoke-WebRequest "http://127.0.0.1:$port/v1/models" -UseBasicParsing -TimeoutSec 3
          return $true
        }
      } catch {} finally { $c.Dispose() }
    }
    return $false
  }
  function Test-Node { try { return [int]((& node --version) -replace '^v(\d+).*$', '$1') -ge 22 } catch { return $false } }

  # A program that was just installed is found by new windows; an older one is told where it is. Each folder once: with a
  # Path of about 8,000 characters npx no longer finds the command it has just installed.
  function Update-Path {
    $all = [Environment]::GetEnvironmentVariable('Path', 'Machine'), [Environment]::GetEnvironmentVariable('Path', 'User'), $env:Path
    $env:Path = (($all -join ';') -split ';' | Where-Object { $_ } | Select-Object -Unique) -join ';'
  }

  if (-not (Test-Node)) { Update-Path }
  $app = Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama app.exe'
  $missing = @()
  if (-not (Test-Serves) -and -not (Test-Path $app)) { $missing += 'Ollama.Ollama' }
  if (-not (Test-Node)) { $missing += 'OpenJS.NodeJS.LTS' }
  if ($missing) {
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
      Write-Host "`nThis Windows has no winget. Install Ollama (ollama.com) and Node.js (nodejs.org), then run this again."
      return
    }
    Write-Host "`nInstalling what is missing: winget install $($missing -join ' ')"
    winget install @missing
    Update-Path
    if (-not (Test-Node)) {
      Write-Host "`nNode.js is not here yet. Install it from nodejs.org, then run this again."
      return
    }
  }
  if (-not (Test-Serves) -and (Test-Path $app)) {
    if ($missing -notcontains 'Ollama.Ollama') {
      Write-Host "`nOpening Ollama"
      Start-Process $app
    }
    # It takes a few seconds to come up. When it does not, `join` says how to start it.
    for ($i = 0; $i -lt 30 -and -not (Test-Serves); $i++) { Start-Sleep 1 }
  }

  $with = if ($args) { $args } else { @('--paid-by', 'orrerynode.com') }
  Write-Host "`nStarting the node: npx -y orrery-node join $with"
  npx.cmd -y orrery-node join @with
} @args
