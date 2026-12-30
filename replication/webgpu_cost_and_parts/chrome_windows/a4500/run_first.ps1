# Item S of PROTOCOL.md: the page of the accuracy test in the installed Chrome, without a window and with a new profile; ends its own processes
param([string]$sub = 'dados', [string]$extra = '')
$d = Join-Path $env:TEMP 'tof33'; Set-Location $d; New-Item -ItemType Directory -Force $sub | Out-Null
$n = Start-Process node -ArgumentList 'out/painel27/safari/servidor.mjs','8361',$sub -PassThru -WindowStyle Hidden
Start-Sleep 1
$a = @('--headless=new',"--user-data-dir=$d\perfil_$sub",'--no-first-run','--no-default-browser-check','--remote-debugging-port=9399'); if ($extra) { $a += $extra.Split(' ') }; $a += 'http://127.0.0.1:8361/'
$c = Start-Process 'C:\Program Files\Google\Chrome\Application\chrome.exe' -ArgumentList $a -PassThru -WindowStyle Hidden
for ($i = 0; $i -lt 420; $i++) { Start-Sleep 2; if ((Test-Path "$sub\FIM.json") -or (Get-ChildItem $sub -Filter 'erro_*' -ErrorAction SilentlyContinue)) { break } }
(Get-ChildItem $sub -Filter '*.json').Count; Get-ChildItem $sub -Filter 'erro_*' | ForEach-Object { Get-Content $_.FullName }
Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like "*tof33*perfil_$sub*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Stop-Process -Id $n.Id -Force -ErrorAction SilentlyContinue
