# Windows PowerShell 5.1: önce -WhatIf ile inceleyin.
param(
    [switch]$WhatIf,
    [string]$GeriAl
)

$runKey = 'SOFTWARE\Microsoft\Windows\CurrentVersion\Run'
$views = @([Microsoft.Win32.RegistryView]::Registry32)
if ([Environment]::Is64BitOperatingSystem) {
    $views = @([Microsoft.Win32.RegistryView]::Registry64, [Microsoft.Win32.RegistryView]::Registry32)
}

function Test-TargetName {
    param([string]$Name)
    return $Name -match '^(GoogleChromeAutoLaunch|MicrosoftEdgeAutoLaunch)(_[a-zA-Z0-9]+)?$' -or
        $Name -in @('OneDrive', 'Adobe Acrobat Synchronizer', 'NvBackend', 'ShadowPlay')
}

function Test-TargetCommand {
    param([string]$Name, [string]$Command)
    if ($Command -notmatch '^\s*(?:"(?<exe>[^"]+\.exe)"|(?<exe>.+?\.exe))(?=\s|$)') {
        return $false
    }
    $exe = [IO.Path]::GetFileName($Matches.exe)
    if ($Name -match '^GoogleChromeAutoLaunch(_[a-zA-Z0-9]+)?$') { return $exe -ieq 'chrome.exe' }
    if ($Name -match '^MicrosoftEdgeAutoLaunch(_[a-zA-Z0-9]+)?$') { return $exe -ieq 'msedge.exe' }
    switch ($Name) {
        'OneDrive' { return $exe -ieq 'OneDrive.exe' }
        'Adobe Acrobat Synchronizer' { return $exe -ieq 'AdobeCollabSync.exe' }
        'NvBackend' { return $exe -ieq 'NvBackend.exe' }
        'ShadowPlay' {
            return $exe -ieq 'rundll32.exe' -and
                $Command -match '(?i)nvspcap(64|32)?\.dll["\s]*,\s*ShadowPlayOnSystemStart(?:\s|$)'
        }
    }
    return $false
}

function Open-RunKey {
    param([string]$Hive, [string]$View, [bool]$Writable)
    $base = [Microsoft.Win32.RegistryKey]::OpenBaseKey(
        [Microsoft.Win32.RegistryHive]::$Hive,
        [Microsoft.Win32.RegistryView]::$View
    )
    try {
        return $base.OpenSubKey($runKey, $Writable)
    } finally {
        $base.Dispose()
    }
}

function Test-BackupEntry {
    param($Entry)
    return $null -ne $Entry -and
        $Entry.Hive -in @('CurrentUser', 'LocalMachine') -and
        $Entry.View -in @($views | ForEach-Object { $_.ToString() }) -and
        $Entry.Kind -in @('String', 'ExpandString') -and
        $Entry.Value -is [string] -and
        (Test-TargetName $Entry.Name) -and
        (Test-TargetCommand $Entry.Name $Entry.Value)
}

$userSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value

if ($GeriAl) {
    try {
        $backup = Import-Clixml -LiteralPath $GeriAl -ErrorAction Stop
        if ($backup.Version -ne 1 -or $backup.Computer -ne $env:COMPUTERNAME -or
            $backup.UserSid -ne $userSid -or @($backup.Entries).Count -eq 0) {
            throw 'Yedek bu bilgisayara ve kullanıcıya ait değil veya geçersiz.'
        }
        foreach ($entry in $backup.Entries) {
            if (-not (Test-BackupEntry $entry)) { throw 'Yedekte izin verilmeyen veya geçersiz bir kayıt var.' }
        }
    } catch {
        Write-Error "Yedek okunamadı: $($_.Exception.Message)"
        exit 1
    }

    Write-Host "`nGeri alınacak kayıtlar:"
    $backup.Entries | Select-Object Hive, View, Name | Format-Table -AutoSize | Out-Host
    if ($WhatIf) { Write-Host 'Ön izleme: hiçbir değişiklik yapılmadı.'; exit }
    if ((Read-Host 'Geri almak için EVET yazın') -ne 'EVET') {
        Write-Host 'Geri alma iptal edildi.'
        exit
    }

    $failures = 0
    foreach ($entry in $backup.Entries) {
        $key = $null
        try {
            $key = Open-RunKey -Hive $entry.Hive -View $entry.View -Writable $true
            if ($null -eq $key) { throw 'Başlangıç anahtarı bulunamadı.' }
            if ($key.GetValueNames() -contains $entry.Name) {
                Write-Warning "Mevcut kayıt değiştirilmedi: $($entry.Hive) / $($entry.View) / $($entry.Name)"
                continue
            }
            $kind = [Microsoft.Win32.RegistryValueKind]::$($entry.Kind)
            $key.SetValue($entry.Name, $entry.Value, $kind)
            Write-Host "Geri alındı: $($entry.Hive) / $($entry.View) / $($entry.Name)"
        } catch {
            $failures++
            Write-Warning "Geri alınamadı: $($entry.Hive) / $($entry.View) / $($entry.Name). $($_.Exception.Message)"
        } finally {
            if ($null -ne $key) { $key.Dispose() }
        }
    }
    if ($failures -gt 0) { exit 1 }
    exit
}

$entries = @(
    foreach ($hive in @('CurrentUser', 'LocalMachine')) {
        foreach ($view in $views) {
            # HKCU\Software is shared between registry views on Windows 10.
            if ($hive -eq 'CurrentUser' -and $view -ne $views[0]) { continue }
            $key = $null
            try {
                $key = Open-RunKey -Hive $hive -View $view.ToString() -Writable $false
                if ($null -eq $key) { continue }
                foreach ($name in $key.GetValueNames()) {
                    if (-not (Test-TargetName $name)) { continue }
                    $kind = $key.GetValueKind($name).ToString()
                    $value = $key.GetValue($name, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
                    if ($kind -notin @('String', 'ExpandString') -or
                        $value -isnot [string] -or -not (Test-TargetCommand $name $value)) {
                        Write-Warning "Beklenen programla eşleşmeyen kayıt atlandı: $hive / $view / $name"
                        continue
                    }
                    [PSCustomObject]@{ Hive = $hive; View = $view.ToString(); Name = $name; Kind = $kind; Value = $value }
                }
            } catch {
                Write-Warning "Başlangıç anahtarı okunamadı: $hive / $view. $($_.Exception.Message)"
            } finally {
                if ($null -ne $key) { $key.Dispose() }
            }
        }
    }
)

if ($entries.Count -eq 0) {
    Write-Host 'Eşleşen başlangıç kaydı bulunamadı; değişiklik yapılmadı.'
    exit
}

Write-Host "`nDevre dışı bırakılması önerilen kayıtlar:"
$entries | Select-Object Hive, View, Name, Value | Format-List | Out-Host
Write-Host 'Yalnızca gösterilen Run kayıtları kaldırılır. Programlar silinmez; servisler ve zamanlanmış görevler değiştirilmez.'
if ($WhatIf) { Write-Host 'Ön izleme: hiçbir değişiklik yapılmadı.'; exit }
if ((Read-Host 'Devam etmek için EVET yazın') -ne 'EVET') {
    Write-Host 'İşlem iptal edildi.'
    exit
}

try {
    $backupDir = Join-Path $env:LOCALAPPDATA 'HizlandirYedekleri'
    New-Item -ItemType Directory -Path $backupDir -Force -ErrorAction Stop | Out-Null
    $backupPath = Join-Path $backupDir ("baslangic-{0}.xml" -f [guid]::NewGuid().ToString('N'))
    $backup = [PSCustomObject]@{ Version = 1; Computer = $env:COMPUTERNAME; UserSid = $userSid; Entries = $entries }
    $backup | Export-Clixml -LiteralPath $backupPath -ErrorAction Stop
    $check = Import-Clixml -LiteralPath $backupPath -ErrorAction Stop
    if ($check.Version -ne 1 -or $check.Computer -ne $env:COMPUTERNAME -or
        $check.UserSid -ne $userSid -or @($check.Entries).Count -ne $entries.Count) {
        throw 'Yedek doğrulanamadı.'
    }
    for ($i = 0; $i -lt $entries.Count; $i++) {
        $saved = $check.Entries[$i]
        $original = $entries[$i]
        if (-not (Test-BackupEntry $saved) -or $saved.Hive -cne $original.Hive -or
            $saved.View -cne $original.View -or $saved.Name -cne $original.Name -or
            $saved.Kind -cne $original.Kind -or $saved.Value -cne $original.Value) {
            throw 'Yedek içeriği doğrulanamadı.'
        }
    }
} catch {
    Write-Error "Yedek oluşturulamadı; hiçbir kayıt değiştirilmedi: $($_.Exception.Message)"
    exit 1
}

Write-Host "Yedek: $backupPath"
$failures = 0
foreach ($entry in $entries) {
    $key = $null
    try {
        $key = Open-RunKey -Hive $entry.Hive -View $entry.View -Writable $true
        if ($null -eq $key) { throw 'Başlangıç anahtarı bulunamadı.' }
        if ($key.GetValueNames() -notcontains $entry.Name) {
            Write-Warning "Kayıt artık mevcut değil; atlandı: $($entry.Hive) / $($entry.View) / $($entry.Name)"
            continue
        }
        $current = $key.GetValue($entry.Name, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
        if ($key.GetValueKind($entry.Name).ToString() -cne $entry.Kind -or $current -cne $entry.Value) {
            throw 'Kayıt yedeklemeden sonra değişti; dokunulmadı.'
        }
        $key.DeleteValue($entry.Name, $true)
        Write-Host "Devre dışı bırakıldı: $($entry.Hive) / $($entry.View) / $($entry.Name)"
    } catch {
        $failures++
        Write-Warning "Değiştirilemedi: $($entry.Hive) / $($entry.View) / $($entry.Name). $($_.Exception.Message)"
    } finally {
        if ($null -ne $key) { $key.Dispose() }
    }
}

Write-Host "Geri almak için: .\hizlandir.ps1 -GeriAl `"$backupPath`""
Write-Host 'Sistem genelindeki kayıtlar için yönetici yetkisi gerekebilir. Değişiklikler sonraki oturum açılışında etkili olur.'
if ($failures -gt 0) { exit 1 }
