# Start Traitform and open it in the browser: start.ps1 [-Photos <name>=<folder>, ...] [-Outputs <folder>] [-NoBrowser]
param(
    [string[]] $Photos = @(),
    [string] $Outputs,
    [switch] $NoBrowser
)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$compose = Join-Path $PSScriptRoot 'compose.yaml'

$named = [ordered]@{}
$volumes = @()
$outside = [System.Collections.Specialized.OrderedDictionary]::new([System.StringComparer]::Ordinal)
foreach ($photo in $Photos) {
    if (-not $photo.Contains('=')) {
        [Console]::Error.WriteLine('start.ps1 takes -Photos <name>=<folder>, <name>=<folder>, -Outputs <folder> and -NoBrowser')
        exit 1
    }
    $name, $folder = $photo -split '=', 2
    if ($outside.Contains($name)) {
        [Console]::Error.WriteLine("The name '$name' is given to two photograph folders; give each folder its own name.")
        exit 1
    }
    $outside[$name] = "/data/$name"
    if (Test-Path -LiteralPath $folder -PathType Container) {
        $found = (Get-Item -LiteralPath $folder).FullName.TrimEnd('\')
        $named["the photograph folder '$name'"] = $found
        $volumes += [ordered]@{ type = 'bind'; source = $found; target = "/data/$name"; read_only = $true }
    } else {
        Write-Output "The photograph folder '$name', $folder, is not there. Traitform starts and shows it as not connected."
    }
}
$environment = [ordered]@{ TRAITFORM_OUTSIDE_FOLDERS = (ConvertTo-Json $outside -Compress) }
if ($Outputs) {
    if (Test-Path -LiteralPath $Outputs -PathType Container) {
        $found = (Get-Item -LiteralPath $Outputs).FullName.TrimEnd('\')
        $named["the outputs' folder"] = $found
        $volumes += [ordered]@{ type = 'bind'; source = $found; target = '/outputs' }
        $environment['TRAITFORM_OUTPUTS'] = '/outputs'
    } else {
        Write-Output "The outputs' folder, $Outputs, is not there, so no backup can be made until Traitform starts with it."
    }
}

foreach ($one in $named.Keys) {
    foreach ($other in $named.Keys) {
        $a = $named[$one]
        $b = $named[$other]
        if ($one -ne $other -and "$b\".StartsWith("$a\", [System.StringComparison]::OrdinalIgnoreCase)) {
            $first = $one.Substring(0, 1).ToUpper() + $one.Substring(1)
            [Console]::Error.WriteLine("$first, $a, and $other, $b, are not apart: neither may be or hold the other.")
            exit 1
        }
    }
}

$env:TRAITFORM_BUILD = 'cu132'
$cuda = docker compose --file $compose config --images
$env:TRAITFORM_BUILD = 'cpu'
$service = [ordered]@{ environment = $environment; volumes = $volumes }
docker run --rm --gpus all --pull never --entrypoint python $cuda -c 'import sys, torch; sys.exit(not torch.cuda.is_available())' 2>&1 | Out-Null
if ($LASTEXITCODE -eq 0) {
    $env:TRAITFORM_BUILD = 'cu132'
    $service['gpus'] = 'all'
}
Write-Output "Starting Traitform's $env:TRAITFORM_BUILD build."

# Compose reads $ in a file as the start of a variable and $$ as one $, so each $ is doubled.
$override = (ConvertTo-Json @{ services = @{ traitform = $service } } -Depth 6 -Compress).Replace('$', '$$')
$since = docker info --format '{{.SystemTime}}'
$said = $override | docker compose --file $compose --file - up --detach --wait 2>&1
if ($LASTEXITCODE -ne 0) {
    [Console]::Error.WriteLine('Traitform did not start. What it said:')
    $said | ForEach-Object { [Console]::Error.WriteLine("$_") }
    docker compose --file $compose logs --since $since traitform
    exit 1
}

$address = docker compose --file $compose exec -T --user root traitform python -m traitform_web.container way-in
if ($NoBrowser) {
    Write-Output "Open this address in a browser now. It opens Traitform once: $address"
} else {
    Start-Process $address
}
