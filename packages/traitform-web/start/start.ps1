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
$outside = [ordered]@{}
foreach ($photo in $Photos) {
    $name, $folder = $photo -split '=', 2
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

$override = ConvertTo-Json @{ services = @{ traitform = $service } } -Depth 6 -Compress
$override | docker compose --file $compose --file - up --detach --wait
if ($LASTEXITCODE -ne 0) {
    [Console]::Error.WriteLine('Traitform did not start. What it said:')
    docker compose --file $compose logs --tail 20 traitform
    exit 1
}

$address = docker compose --file $compose exec -T --user root traitform python -m traitform_web.container way-in
if ($NoBrowser) {
    Write-Output "Open this address in a browser now. It opens Traitform once: $address"
} else {
    Start-Process $address
}
