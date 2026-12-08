# Sandogh local server (Windows PowerShell) - serves this folder at http://localhost:PORT/Sandogh/
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

# pick a free port: 8080, 8081, 8082
$port = 0
$listener = $null
foreach ($p in 8080, 8081, 8082) {
  try {
    $listener = New-Object System.Net.HttpListener
    $listener.Prefixes.Add("http://localhost:$p/")
    $listener.Start()
    $port = $p
    break
  } catch {
    if ($listener) { $listener.Close(); $listener = $null }
  }
}
if (-not $port) {
  Write-Host 'No free port found (8080-8082). Close other programs and try again.'
  exit 1
}

$home = "http://localhost:$port/Sandogh/"
Write-Host "Sandogh is running at: $home"
Write-Host 'Keep this window open. Close it to stop the program.'
Start-Process $home

$mime = @{
  '.html' = 'text/html; charset=utf-8'
  '.js'   = 'application/javascript; charset=utf-8'
  '.mjs'  = 'application/javascript; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.txt'  = 'text/plain; charset=utf-8'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.webp' = 'image/webp'
  '.gif'  = 'image/gif'
  '.svg'  = 'image/svg+xml'
  '.ico'  = 'image/x-icon'
  '.woff' = 'font/woff'
  '.woff2'= 'font/woff2'
  '.map'  = 'application/json'
}

while ($listener.IsListening) {
  try {
    $ctx = $listener.GetContext()
  } catch { break }
  try {
    $rel = $ctx.Request.Url.AbsolutePath
    if ($rel -eq '/') { $rel = '/Sandogh/' }
    $rel = $rel.Replace('/', '\')
    $file = [System.IO.Path]::GetFullPath($root + $rel)
    if (-not $file.StartsWith([System.IO.Path]::GetFullPath($root))) {
      $ctx.Response.StatusCode = 403; $ctx.Response.Close(); continue
    }
    if ($file.EndsWith('\')) { $file = Join-Path $file 'index.html' }
    elseif (Test-Path $file -PathType Container) { $file = Join-Path $file 'index.html' }
    if (Test-Path $file -PathType Leaf) {
      $bytes = [System.IO.File]::ReadAllBytes($file)
      $ext = [System.IO.Path]::GetExtension($file).ToLower()
      if ($mime.ContainsKey($ext)) { $ctx.Response.ContentType = $mime[$ext] }
      $ctx.Response.ContentLength64 = $bytes.Length
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $ctx.Response.StatusCode = 404
    }
    $ctx.Response.Close()
  } catch {
    try { $ctx.Response.StatusCode = 500; $ctx.Response.Close() } catch { }
  }
}
