# Item S of PROTOCOL.md: the rest of the 27 files on the integrated GPU, which Chrome chose by itself, and all of them on the RTX A4500, chosen by a switch of Chrome; ends its own processes
$d = Join-Path $env:TEMP 'tof33'; Set-Location $d; $jobs = @(@('dados','8361','9399',''), @('dados_nv','8362','9398','--force_high_performance_gpu')); $srv = @()
foreach ($j in $jobs) { New-Item -ItemType Directory -Force $j[0] | Out-Null; $srv += Start-Process node -ArgumentList 'out/painel27/safari/servidor.mjs',$j[1],$j[0] -PassThru -WindowStyle Hidden; Start-Sleep 1
  $a = @('--headless=new',"--user-data-dir=$d\perfil2_$($j[0])",'--no-first-run','--no-default-browser-check',"--remote-debugging-port=$($j[2])"); if ($j[3]) { $a += $j[3] }; $a += "http://127.0.0.1:$($j[1])/"
  Start-Process 'C:\Program Files\Google\Chrome\Application\chrome.exe' -ArgumentList $a -WindowStyle Hidden }
for ($i = 0; $i -lt 1500; $i++) { Start-Sleep 2; $n = @($jobs | Where-Object { (Get-ChildItem $_[0] -Filter 'FIM*').Count -or (Get-ChildItem $_[0] -Filter 'erro_*').Count -or (Get-ChildItem $_[0] -Filter '*thingi*.json').Count -ge 54 }).Count; if ($n -eq 2) { break } }
Start-Sleep 5; foreach ($j in $jobs) { "$($j[0]) $((Get-ChildItem $j[0] -Filter '*thingi*.json').Count)"; Get-ChildItem $j[0] -Filter 'erro_*' | ForEach-Object { Get-Content $_.FullName } }
Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'chrome.exe' -and $_.CommandLine -like '*tof33*perfil*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
$srv | ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
tar czf d2.tgz dados dados_nv; 'FIM'
