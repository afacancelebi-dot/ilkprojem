# Windows PowerShell 5.1 ile çalıştırın. Yönetici yetkisi otomatik olarak istenmez.

function Clear-TemporaryFiles {
    param([Parameter(Mandatory = $true)][string]$Path)

    $cutoff = (Get-Date).AddHours(-24)
    try {
        $root = Get-Item -LiteralPath $Path -Force -ErrorAction Stop
        if (-not $root.PSIsContainer -or ($root.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            Write-Warning "Güvenli bir klasör olmadığı için atlandı: $Path"
            return
        }
    } catch {
        Write-Warning "Klasöre erişilemedi: $Path. $($_.Exception.Message)"
        return
    }

    $directories = New-Object 'System.Collections.Generic.Stack[string]'
    $directories.Push($root.FullName)
    $removed = 0
    $failed = 0

    while ($directories.Count -gt 0) {
        $directory = $directories.Pop()
        try {
            $current = Get-Item -LiteralPath $directory -Force -ErrorAction Stop
            if (-not $current.PSIsContainer -or ($current.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
                Write-Warning "Bağlantı veya geçersiz klasör atlandı: $directory"
                continue
            }
            $items = @(Get-ChildItem -LiteralPath $directory -Force -ErrorAction Stop)
        } catch {
            Write-Warning "Klasör okunamadı: $directory. $($_.Exception.Message)"
            $failed++
            continue
        }

        foreach ($item in $items) {
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
                continue
            }
            if ($item.PSIsContainer) {
                $directories.Push($item.FullName)
            } elseif ($item.LastWriteTime -lt $cutoff) {
                try {
                    Remove-Item -LiteralPath $item.FullName -Force -ErrorAction Stop
                    $removed++
                } catch {
                    Write-Warning "Dosya silinemedi: $($item.FullName). $($_.Exception.Message)"
                    $failed++
                }
            }
        }
    }

    Write-Host "${Path}: $removed dosya silindi; $failed işlem başarısız oldu. Klasörler ve son 24 saatte değiştirilmiş dosyalar korundu."
}

$tempPaths = @($env:TEMP, (Join-Path $env:SystemRoot 'Temp')) |
    Where-Object { -not [string]::IsNullOrWhiteSpace($_) } |
    Select-Object -Unique

Write-Host "`nGeçici dosya temizliği"
Write-Host "Yalnızca aşağıdaki klasörlerde 24 saatten eski dosyalar silinir; klasörler ve bağlantılar silinmez."
$tempPaths | ForEach-Object { Write-Host "  $_" }
$answer = Read-Host "Devam etmek için EVET yazın"
if ($answer -eq 'EVET') {
    foreach ($path in $tempPaths) {
        Clear-TemporaryFiles -Path $path
    }
} else {
    Write-Host "Temizlik yapılmadı."
}

Write-Host "`nOturum açıldığında başlayan programlar"
Write-Host "(Windows başlangıç komutları; zamanlanmış görevler ve servisler bu listeye dahil değildir.)"
try {
    $startup = @(Get-CimInstance -ClassName Win32_StartupCommand -ErrorAction Stop)
    if ($startup.Count -eq 0) {
        Write-Host "Başlangıç programı bulunamadı."
    } else {
        $startup | Select-Object Name, Command, Location, User | Format-List | Out-Host
    }
} catch {
    Write-Warning "Başlangıç programları listelenemedi: $($_.Exception.Message)"
}

Write-Host "`nCPU kullanımı yaklaşık 2 saniye boyunca ölçülüyor..."
try {
    $first = @{}
    foreach ($process in @(Get-Process -ErrorAction Stop)) {
        try {
            $cpuSeconds = $process.TotalProcessorTime.TotalSeconds
            $first[$process.Id] = @{
                StartTime = $process.StartTime.ToUniversalTime().Ticks
                CpuSeconds = $cpuSeconds
                Timestamp = [Diagnostics.Stopwatch]::GetTimestamp()
            }
        } catch {
            # Korunan veya ölçüm sırasında kapanan süreçler CPU listesinde yer almaz.
        }
    }

    Start-Sleep -Seconds 2
    $processes = @(Get-Process -ErrorAction Stop)
    $cpuResults = foreach ($process in $processes) {
        try {
            $cpuSeconds = $process.TotalProcessorTime.TotalSeconds
            $timestamp = [Diagnostics.Stopwatch]::GetTimestamp()
            $previous = $first[$process.Id]
            if ($null -eq $previous -or $process.StartTime.ToUniversalTime().Ticks -ne $previous.StartTime) {
                continue
            }
            $elapsed = ($timestamp - $previous.Timestamp) / [double][Diagnostics.Stopwatch]::Frequency
            if ($elapsed -gt 0 -and $cpuSeconds -ge $previous.CpuSeconds) {
                [PSCustomObject]@{
                    Program = $process.ProcessName
                    PID = $process.Id
                    'CPU %' = [math]::Round(100 * ($cpuSeconds - $previous.CpuSeconds) / $elapsed / [Environment]::ProcessorCount, 2)
                }
            }
        } catch {
            # Korunan veya ölçüm sırasında kapanan süreçler CPU listesinde yer almaz.
        }
    }

    Write-Host "`nEn çok CPU kullanan 5 süreç (tüm mantıksal işlemcilerin toplam kapasitesine göre):"
    if (@($cpuResults).Count -eq 0) {
        Write-Warning "CPU kullanımı ölçülebilen süreç bulunamadı."
    } else {
        $cpuResults | Sort-Object 'CPU %' -Descending | Select-Object -First 5 | Format-Table -AutoSize | Out-Host
    }

    Write-Host "`nEn çok RAM kullanan 5 süreç (çalışma kümesi):"
    $processes | Sort-Object WorkingSet64 -Descending | Select-Object -First 5 `
        @{Name = 'Program'; Expression = { $_.ProcessName }}, `
        @{Name = 'PID'; Expression = { $_.Id }}, `
        @{Name = 'RAM (MB)'; Expression = { [math]::Round($_.WorkingSet64 / 1MB, 2) }} |
        Format-Table -AutoSize | Out-Host
    Write-Host "Not: Erişilemeyen veya ölçüm sırasında kapanan süreçler CPU listesine dahil edilmez."
} catch {
    Write-Warning "Süreçler listelenemedi: $($_.Exception.Message)"
}
.\temizlik.ps1
