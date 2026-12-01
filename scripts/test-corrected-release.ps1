#Requires -Version 7.4
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Import-Module (Join-Path $PSScriptRoot 'ReleaseTools.psm1') -Force -DisableNameChecking
$projectRoot = Split-Path -Parent $PSScriptRoot
$fixture = Join-Path ([IO.Path]::GetTempPath()) "mdvisualizer-correction-$([guid]::NewGuid())"
New-Item -ItemType Directory -Path $fixture | Out-Null

function Assert-Rejected([scriptblock]$Action, [string]$Message) {
    try { & $Action | Out-Null }
    catch {
        if ($_.Exception.Message.Contains($Message)) { return }
        throw
    }
    throw "想定した拒否がありません: $Message"
}

try {
    foreach ($case in @(
        @{ Previous = 'v0.0.19'; Version = '0.0.19.1'; Package = '0.0.19+1'; Prerelease = $false },
        @{ Previous = 'v0.0.19.4'; Version = '0.0.19.5'; Package = '0.0.19+beta.5'; Prerelease = $true }
    )) {
        $ledger = @([pscustomobject]@{ repository = 'MdVisualizer'; tag = $case.Previous; prerelease = $case.Prerelease })
        $argsForPlan = @{ PreviousTag = $case.Previous; Version = $case.Version; WithdrawnReleases = $ledger; PublishedReleases = @() }
        $plan = Get-GitHubCorrectionPlan @argsForPlan
        if ($plan.Branch -cne 'feature/v0.0.19' -or $plan.Prerelease -ne $case.Prerelease) {
            throw '版系列のブランチまたは配布区分を引き継いでいません。'
        }
        Assert-Rejected { Get-GitHubCorrectionPlan -PreviousTag $case.Previous -Version '0.0.20.1' -WithdrawnReleases $ledger -PublishedReleases @() } '同じ版系列'
        Assert-Rejected { Get-GitHubCorrectionPlan -PreviousTag $case.Previous -Version $case.Version -WithdrawnReleases $ledger -PublishedReleases @([pscustomobject]@{tag_name=$case.Previous}) } '旧Release'
        Assert-Rejected { Get-GitHubCorrectionPlan -PreviousTag $case.Previous -Version $case.Version -WithdrawnReleases $ledger -PublishedReleases @([pscustomobject]@{tag_name="v$($case.Version)"}) } '未公開'
        $usedLedger = $ledger + [pscustomobject]@{ repository = 'MdVisualizer'; tag = "v$($case.Version)"; prerelease = $case.Prerelease }
        Assert-Rejected { Get-GitHubCorrectionPlan -PreviousTag $case.Previous -Version $case.Version -WithdrawnReleases $usedLedger -PublishedReleases @() } '再利用'
        Assert-Rejected { Get-GitHubCorrectionPlan -PreviousTag $case.Previous -Version $case.Version -WithdrawnReleases @() -PublishedReleases @() } '取り下げ台帳'
        Write-Host "$($case.Previous) → v$($case.Version): ブランチ、区分、使用済み番号の保護"
    }

    $configPath = Join-Path $fixture 'release-config.json'
    $config = Get-Content -LiteralPath (Join-Path $projectRoot 'packaging/release-config.json') -Raw | ConvertFrom-Json
    foreach ($case in @(
        @{ Package = '0.0.19'; Version = '0.0.19.0'; Resource = '0.0.19' },
        @{ Package = '0.0.19+beta.5'; Version = '0.0.19.5'; Resource = '0.0.19+5' },
        @{ Package = '0.0.19.5'; Version = '0.0.19.5'; Resource = '0.0.19+5' }
    )) {
        $config.application.packageVersion = $case.Package
        $config.application.msixVersion = $case.Version
        $config | ConvertTo-Json -Depth 15 | Set-Content -LiteralPath $configPath -Encoding utf8NoBOM
        $configuration = Import-ReleaseConfiguration -Path $configPath -ProjectRoot $projectRoot
        $artifacts = Get-ReleaseArtifacts -Configuration $configuration -Channel beta
        if ($artifacts.PackageVersion -cne $case.Version -or
            (Get-ReleaseResourceVersion -Configuration $configuration) -cne $case.Resource -or
            (Get-ConfiguredHistoryVersion -Configuration $configuration) -cne 'v0.0.19') { throw '配布版、実行ファイル版、版系列が不一致です。' }
    }

    $config.application.packageVersion = '0.0.19+beta.5'
    $config | ConvertTo-Json -Depth 15 | Set-Content -LiteralPath $configPath -Encoding utf8NoBOM
    $manifest = Get-Content -LiteralPath (Join-Path $projectRoot 'packaging/msix/AppxManifest.xml.in') -Raw
    $manifest = $manifest.Replace('@@IDENTITY_NAME@@','com.mdvisualizer.viewer').Replace('@@PUBLISHER@@','CN=KotorinChunChun').
        Replace('@@PACKAGE_VERSION@@','0.0.19.5').Replace('@@ARCHITECTURE@@','x64').Replace('@@PUBLISHER_DISPLAY_NAME@@','MdVisualizer')
    [xml]$xml = $manifest
    if ($xml.Package.Applications.Application.Id -cne 'MdVisualizer') { throw 'MSIX ApplicationIdが変わりました。' }
    $msix = Join-Path $fixture 'MdVisualizer_0.0.19.5_x64.msix'
    $zip = [IO.Compression.ZipFile]::Open($msix, [IO.Compression.ZipArchiveMode]::Create)
    try {
        $writer = [IO.StreamWriter]::new($zip.CreateEntry('AppxManifest.xml').Open())
        try { $writer.Write($manifest) } finally { $writer.Dispose() }
    } finally { $zip.Dispose() }

    $installer = Join-Path $fixture 'MdVisualizer.appinstaller'
    & (Join-Path $PSScriptRoot 'package-MdVisualizer-appinstaller.ps1') -MsixPath $msix -OutputPath $installer -ConfigPath $configPath -ChannelBaseUri 'https://example.invalid/beta/'
    [xml]$document = Get-Content -LiteralPath $installer -Raw
    $package = $document.AppInstaller.MainPackage
    if ($document.AppInstaller.Version -cne '0.0.19.5' -or $package.Version -cne '0.0.19.5' -or
        $package.Uri -cne 'https://example.invalid/beta/MdVisualizer_0.0.19.5_x64.msix' -or
        $package.Name -cne 'com.mdvisualizer.viewer' -or $package.Publisher -cne 'CN=KotorinChunChun') {
        throw 'App Installerの版、識別子、または参照先が不一致です。'
    }
    Write-Host '3成分互換、4成分版、MSIX識別子、App Installerを検証しました。'
} finally {
    $temp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\','/') + [IO.Path]::DirectorySeparatorChar
    $resolved = (Resolve-Path -LiteralPath $fixture).Path
    if (!$resolved.StartsWith($temp, [StringComparison]::OrdinalIgnoreCase) -or
        [IO.Path]::GetFileName($resolved) -cnotmatch '^mdvisualizer-correction-[0-9a-f-]{36}$') { throw '専用試験フォルダー以外は削除できません。' }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}
