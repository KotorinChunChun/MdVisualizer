#Requires -Version 7.4
[CmdletBinding(SupportsShouldProcess)]
param(
    [switch]$ReleaseIntentConfirmed,
    [switch]$PublishConfirmed,
    [string]$PreviousTag,
    [string]$CorrectionNotes,
    [string]$WithdrawalLedgerPath
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if (!$ReleaseIntentConfirmed -or !$PublishConfirmed) { throw '公開にはリリースとGitHub公開の明示確認が必要です。' }
$root = Split-Path -Parent $PSScriptRoot
$repo = 'KotorinChunChun/MdVisualizer'
$config = Get-Content (Join-Path $root 'packaging/release-config.json') -Raw | ConvertFrom-Json
Import-Module (Join-Path $PSScriptRoot 'ReleaseTools.psm1') -Force
$version = $config.application.msixVersion
$isCorrection = [bool]($PreviousTag -or $CorrectionNotes -or $WithdrawalLedgerPath)
if ($isCorrection -and (!$PreviousTag -or !$CorrectionNotes -or !$WithdrawalLedgerPath)) {
    throw '訂正公開には旧タグ、訂正後の本文、取り下げ台帳が必要です。'
}
if ($version -cnotmatch '^\d+\.\d+\.\d+\.\d+$') { throw 'MSIX版が不正です。' }
function GitChecked([string[]]$Arguments) {
    $result = & git -c "safe.directory=$root" -C $root @Arguments
    if ($LASTEXITCODE) { throw 'Git検査に失敗しました。' }
    $result
}
function GhChecked([string[]]$Arguments) {
    $result = & gh @Arguments
    if ($LASTEXITCODE) { throw 'GitHub操作に失敗しました。既存Releaseは上書きしません。' }
    $result
}
if (@(GitChecked @('status','--porcelain')).Count) { throw '公開元の未コミット差分を解決してください。' }
$commit = GitChecked @('rev-parse','HEAD')
$metadata = GhChecked @('api',"repos/$repo") | ConvertFrom-Json
if ($metadata.private -or $metadata.full_name -cne $repo) { throw '指定した公開リポジトリが必要です。' }
$existing = @(GhChecked @('api','--paginate','--slurp',"repos/$repo/releases?per_page=100") |
    ConvertFrom-Json -NoEnumerate | ForEach-Object { foreach ($page in $_) { $page } })
if (@($existing | Where-Object tag_name -CEQ "v$version").Count) { throw '同版Releaseは既に存在します。' }

$remoteBranch = 'main'
$prerelease = $true
if ($isCorrection) {
    $ledger = Get-Content -LiteralPath $WithdrawalLedgerPath -Raw | ConvertFrom-Json
    if ($ledger.schemaVersion -ne 1) { throw '取り下げ台帳の形式に対応していません。' }
    $plan = Get-GitHubCorrectionPlan -PreviousTag $PreviousTag -Version $version -WithdrawnReleases @($ledger.releases) -PublishedReleases $existing
    $remoteBranch = $plan.Branch
    $prerelease = $plan.Prerelease
    if ($prerelease -ne ([string]$config.application.publicVersion -cmatch ' beta$')) {
        throw '今回のビルド設定と台帳の配布区分が一致しません。'
    }
    if (!(GitChecked @('ls-remote','origin',"refs/tags/$PreviousTag"))) { throw '取り下げた版のGitタグがありません。' }
    if ([string]::IsNullOrWhiteSpace((Get-Content -LiteralPath $CorrectionNotes -Raw))) { throw '訂正後のRelease本文を用意してください。' }
}
$remote = GitChecked @('ls-remote','origin',"refs/heads/$remoteBranch")
if (($remote -split '\s+')[0] -cne $commit) { throw '公開ブランチと採用コミットが一致しません。' }

$newTagRef = "refs/tags/v$version"
$tagRows = @(GitChecked @('ls-remote','origin',$newTagRef,"$newTagRef^{}"))
$reuseTag = $false
if ($tagRows.Count) {
    $peeled = @($tagRows | Where-Object { ($_ -split '\s+')[1] -ceq "$newTagRef^{}" })
    $tagCommit = if ($peeled.Count) { ($peeled[0] -split '\s+')[0] } else { ($tagRows[0] -split '\s+')[0] }
    if (!$isCorrection -or $tagCommit -cne $commit) { throw '同版タグは既に存在します。' }
    $reuseTag = $true
}
$msix = Join-Path $root "release/msix/MdVisualizer_${version}_x64.msix"
$zip = Join-Path $root "release/MdVisualizer_${version}_x64_portable.zip"
$cer = Join-Path $root 'release/msix/MdVisualizer.cer'
foreach ($file in @($msix,$zip,$cer)) { if (!(Test-Path $file -PathType Leaf)) { throw '必要な配布物がありません。' } }
$certificate = [Security.Cryptography.X509Certificates.X509Certificate2]::new($cer)
try {
    if ($certificate.HasPrivateKey -or $certificate.Subject -cne 'CN=KotorinChunChun' -or
        $certificate.Thumbprint -cne '475BABC3C3D1E871D90503D45CC5236216D85EE8') { throw '公開証明書が固定値と一致しません。' }
} finally { $certificate.Dispose() }
$sdk = Get-ChildItem 'C:/Program Files (x86)/Windows Kits/10/bin' -Directory | Where-Object Name -Match '^10\.' |
    Sort-Object { [version]$_.Name } -Descending | ForEach-Object { Join-Path $_.FullName 'x64/signtool.exe' } |
    Where-Object { Test-Path $_ } | Select-Object -First 1
if (!$sdk) { throw 'signtoolがありません。' }
& $sdk verify /pa /v $msix
if ($LASTEXITCODE) { throw '実MSIXの署名を検証できません。' }
$archive = [IO.Compression.ZipFile]::OpenRead($msix)
try {
    $entry = $archive.GetEntry('AppxManifest.xml')
    $reader = [IO.StreamReader]::new($entry.Open())
    try { [xml]$manifest = $reader.ReadToEnd() } finally { $reader.Dispose() }
    if ($manifest.Package.Identity.Name -cne 'com.mdvisualizer.viewer' -or $manifest.Package.Identity.Version -cne $version -or
        $manifest.Package.Identity.Publisher -cne 'CN=KotorinChunChun' -or
        $manifest.Package.Applications.Application.Executable -cne 'mdvisualizer.exe' -or
        $manifest.Package.Applications.Application.Id -cne 'MdVisualizer') { throw '実MSIXの固定Identityが一致しません。' }
} finally { $archive.Dispose() }
$executable = Get-Item -LiteralPath (Join-Path $root 'src-tauri/target/release/mdvisualizer.exe')
Assert-ReleaseExecutableVersion -Info $executable.VersionInfo -ExpectedVersion $version
$archive = [IO.Compression.ZipFile]::OpenRead($zip)
try {
    if ($archive.Entries.Count -ne 1 -or $archive.Entries[0].FullName -cne 'mdvisualizer.exe') { throw 'ZIP内容が許可リストと一致しません。' }
    $stream = $archive.Entries[0].Open()
    try { $hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($stream)) } finally { $stream.Dispose() }
    if ($hash -cne (Get-FileHash -LiteralPath $executable.FullName).Hash) { throw 'ZIPと採用EXEが一致しません。' }
} finally { $archive.Dispose() }
if (!$PSCmdlet.ShouldProcess("$repo v$version", '検証済みWindows成果物をGitHubで公開')) { return }
$sums = Join-Path $root 'release/SHA256SUMS.txt'
@($msix,$zip,$cer) | ForEach-Object { "$((Get-FileHash $_ -Algorithm SHA256).Hash.ToLowerInvariant())  $(Split-Path $_ -Leaf)" } |
    Set-Content $sums -Encoding utf8NoBOM
$notes = if ($isCorrection) { (Resolve-Path -LiteralPath $CorrectionNotes).Path }
else {
    $series = $version.Substring(0, $version.LastIndexOf('.'))
    $source = Join-Path $root "dev/history/v$series/github-release-$version.md"
    $body = Get-Content -LiteralPath $source -Raw
    foreach ($asset in @($msix,$zip,$cer,$sums)) {
        if (!$body.Contains((Split-Path $asset -Leaf))) { throw '公開本文に今回の配布ファイル名がありません。' }
    }
    $output = Join-Path $root 'release/github-notes.md'
    ($body.TrimEnd() + "`n`n採用コミット $commit") | Set-Content -LiteralPath $output -Encoding utf8NoBOM
    $output
}
$channelTitle = if ($prerelease) { ' (beta)' } else { '' }
$releaseArgs = @('release','create',"v$version",$msix,$zip,$cer,$sums,'--repo',$repo,'--target',$commit,
    '--title',"MdVisualizer v$version$channelTitle",'--notes-file',$notes)
if ($prerelease) { $releaseArgs += '--prerelease' }
if ($reuseTag) { $releaseArgs += '--verify-tag' }
GhChecked $releaseArgs
