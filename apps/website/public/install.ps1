<#
Installs the Orchbee command line on Windows from the release the stable channel names:

  irm https://orchbee.com/install.ps1 | iex
  & ([scriptblock]::Create((irm https://orchbee.com/install.ps1))) [-NoPath] [-Version <version>]

It runs in Windows PowerShell 5.1 and PowerShell 7, asks nothing and opens no window.

1. Takes the platform token windows-x86_64: 64-bit Windows 10 or later on an x64 processor, with
   the curl.exe and tar.exe of the Windows system folder (Windows 10 version 1803 and later). On
   any other system it stops here, before anything is downloaded.
2. Reads the feed document https://orchbee.com/update/stable/windows-x86_64/feed.json and its
   detached signature, feed.json.sig beside it, or with -Version the feed pair of that GitHub
   release. A version without a feed is told so in one sentence, and nothing is downloaded or
   installed. Verifies the Ed25519 signature over `orchbee-update-feed-v1\n` and the exact feed
   bytes against $ReleaseKeys (with OpenSSL 3 or Node.js `node:crypto`) before reading the feed or
   downloading any archive. Without either, it says in one line that the signature could not be
   checked and goes on over HTTPS, where the signed release.json that `orchbee install` verifies
   still gates the install.
3. Downloads the .zip the feed names, checks its size and SHA-256 against the feed, unpacks it with
   tar.exe into a temporary folder and runs its `orchbee.exe install`, which verifies the signed
   release.json, activates the version under %LOCALAPPDATA%\Programs\Orchbee (or the folder
   ORCHBEE_INSTALL_DIR names), places the orchbee command in its bin folder and adds that folder to
   the user Path. -NoPath is passed on as --no-path: the user Path stays as it is, and later updates
   keep it so.
4. Removes the temporary folder on every exit, after a failure or Ctrl+C too.

Downloads run through curl.exe with the bounds of install.sh: HTTPS only, at most five redirects,
each document within its size bound. HTTPS_PROXY, ALL_PROXY and NO_PROXY reach curl unchanged;
when neither of the first two is set, curl gets the proxy Windows names for the address, the one
PowerShell itself uses, when there is one.
Messages follow LC_ALL, LC_MESSAGES or LANG: zh-CN for any zh value, otherwise en-US. The file is
ASCII, so the zh-CN messages are written as \u escapes: Windows PowerShell 5.1 reads a download
without a character set as ISO-8859-1 and a script file without a byte order mark in the ANSI code
page, where other bytes would change the script.

One variable exists for tests and rehearsals only:
  ORCHBEE_INSTALL_PS1_FEED  the feed document address in place of orchbee.com's: HTTPS,
                            http://127.0.0.1:<port>/..., or file:///...; only with it may the feed
                            name its archive by a path relative to the feed or verify with $TestKeys

Exit codes: 0 installed; 1 nothing was installed, with the reason; 2 malformed arguments; 10 a
download failed and nothing was installed: no connection, a transfer that broke off or stalled, an
answer over its size bound, or an HTTP status other than 200 (a feed's 404 is a missing release,
1); otherwise the exit code of `orchbee install`. Ctrl+C sets $LASTEXITCODE to 130. Run as a file,
the script exits with its code. Run through irm and iex or as a script block, it never ends the
session that runs it and leaves its code in $LASTEXITCODE, which a caller that needs an exit status
passes on with `; exit $LASTEXITCODE`.

The whole script is one script block run on its last line, so a download cut short runs nothing,
and nothing it defines stays in the session.
#>
& {
param([object[]]$Arguments)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$AsFile = [bool]$MyInvocation.MyCommand.ScriptBlock.File
$Platform = 'windows-x86_64'
$FeedRoot = 'https://orchbee.com/update/stable'
$ReleaseRoot = 'https://github.com/i-need-token/orchbee/releases/download'
$FeedLimit = 65536
$SignatureLimit = 4096
$ArchiveLimit = 1073741824
$FeedDomain = "orchbee-update-feed-v1`n"
# The Ed25519 SubjectPublicKeyInfo DER header that precedes a raw 32-byte public key.
$SpkiPrefix = '302a300506032b6570032100'

# Compiled Ed25519 public keys from apps/orchbee/src/cli/update/signature.rs.
$ReleaseKeys = @(
    '16bcd2b392d5427892787568853a7ff2d2e40393761c25f187823f2818ec1497'
    '16bf2794f79721de5621c2f0d3c23afc96bc91d5183bfaef71b26bae93c14839'
)
$TestKeys = @(
    '02c5eb6b1228c0f555fabd1295d89777920595bae4cfe384f28c4b57edff3518'
)

$Chinese = $false
foreach ($name in 'LC_ALL', 'LC_MESSAGES', 'LANG') {
    $value = [Environment]::GetEnvironmentVariable($name)
    if ($value) {
        $Chinese = $value -match '\Azh'
        break
    }
}
$TestFeed = [string][Environment]::GetEnvironmentVariable('ORCHBEE_INSTALL_PS1_FEED')
# What the steps share: the programs, the feed address and its protocol, the temporary folder.
$Run = @{ Curl = ''; Tar = ''; Proto = '=https'; FeedUrl = ''; Temporary = '' }

# One message in the chosen language.
function Get-Text([string]$En, [string]$Zh, [object[]]$Values) {
    $template = $En
    if ($Chinese) {
        $template = [regex]::Unescape($Zh)
    }
    if ($null -eq $Values -or $Values.Count -eq 0) {
        return $template
    }
    return $template -f $Values
}

function Write-Say([string]$En, [string]$Zh, [object[]]$Values) {
    Write-Host (Get-Text $En $Zh $Values)
}

# Ends the install with exit code $Code and, on standard error, the reason.
function Stop-Install([int]$Code, [string]$En, [string]$Zh, [object[]]$Values) {
    throw ([pscustomobject]@{ OrchbeeInstallCode = $Code; Line = (Get-Text $En $Zh $Values) })
}

function Get-Usage {
    Get-Text 'Usage: & ([scriptblock]::Create((irm https://orchbee.com/install.ps1))) [-NoPath] [-Version <version>]' `
        '\u7528\u6cd5\uff1a& ([scriptblock]::Create((irm https://orchbee.com/install.ps1))) [-NoPath] [-Version <\u7248\u672c>]'
}

function Stop-Usage {
    throw ([pscustomobject]@{ OrchbeeInstallCode = 2; Line = (Get-Usage) })
}

# The options, read as PowerShell spells parameters: -Version <version> (or -Version:<version>),
# -NoPath (or -NoPath:$true), -Help; names in any case. Anything else is malformed.
function Read-Options([object[]]$Arguments) {
    $options = @{ Version = ''; NoPath = $false; Help = $false }
    $list = @($Arguments)
    $index = 0
    while ($index -lt $list.Count) {
        $name = ''
        if ($list[$index] -is [string]) {
            $name = $list[$index].ToLowerInvariant()
        }
        if ($name -eq '-version' -or $name -eq '-version:') {
            if ($index + 1 -ge $list.Count -or $null -eq $list[$index + 1]) {
                Stop-Usage
            }
            $options.Version = [string]$list[$index + 1]
            $index += 2
        } elseif ($name -eq '-nopath') {
            $options.NoPath = $true
            $index += 1
        } elseif ($name -eq '-nopath:' -and $index + 1 -lt $list.Count -and $list[$index + 1] -is [bool]) {
            $options.NoPath = $list[$index + 1]
            $index += 2
        } elseif ($name -eq '-help' -or $name -eq '-h' -or $name -eq '-?') {
            $options.Help = $true
            $index += 1
        } else {
            Stop-Usage
        }
    }
    if ($options.Version -cnotmatch '\A[0-9A-Za-z.-]*\z' -or $options.Version -cmatch '\A\.|\.\z') {
        Stop-Usage
    }
    return $options
}

# One argument of a Windows command line, quoted as CommandLineToArgvW reads it back.
function ConvertTo-ArgumentText([string]$Value) {
    if ($Value.Length -gt 0 -and $Value -notmatch '[\s"]') {
        return $Value
    }
    $text = [regex]::Replace($Value, '(\\*)"', '$1$1\"')
    $text = [regex]::Replace($text, '(\\+)\z', '$1$1')
    return '"' + $text + '"'
}

# Runs a program with its standard input at its end. Its standard output and error go where this
# session's go unless captured; the result holds the exit code and the captured text.
function Invoke-Program([string]$Path, [string[]]$ArgumentList, [switch]$CaptureOutput, [switch]$CaptureError) {
    $info = New-Object System.Diagnostics.ProcessStartInfo
    $info.FileName = $Path
    $info.Arguments = (@($ArgumentList | ForEach-Object { ConvertTo-ArgumentText $_ }) -join ' ')
    $info.UseShellExecute = $false
    $info.RedirectStandardInput = $true
    $info.RedirectStandardOutput = [bool]$CaptureOutput
    $info.RedirectStandardError = [bool]$CaptureError
    $process = [System.Diagnostics.Process]::Start($info)
    try {
        $process.StandardInput.Close()
        $errorText = $null
        if ($CaptureError) {
            $errorText = $process.StandardError.ReadToEndAsync()
        }
        $output = ''
        if ($CaptureOutput) {
            $output = $process.StandardOutput.ReadToEnd()
        }
        if ($CaptureError) {
            $output += $errorText.Result
        }
        $process.WaitForExit()
        return [pscustomobject]@{ Code = $process.ExitCode; Output = $output }
    } finally {
        $process.Dispose()
    }
}

# The bytes of a downloaded file; none when curl wrote no file, as for an empty answer.
function Read-FileBytes([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        return , (New-Object byte[] 0)
    }
    return , [System.IO.File]::ReadAllBytes($Path)
}

function ConvertFrom-Hex([string]$Hex) {
    $bytes = New-Object byte[] ($Hex.Length / 2)
    for ($index = 0; $index -lt $bytes.Length; $index += 1) {
        $bytes[$index] = [Convert]::ToByte($Hex.Substring($index * 2, 2), 16)
    }
    return , $bytes
}

function Get-Sha256Hex($Bytes) {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $digest = $sha.ComputeHash($Bytes)
    } finally {
        $sha.Dispose()
    }
    return (@($digest | ForEach-Object { $_.ToString('x2') }) -join '')
}

function Get-FileSha256Hex([string]$Path) {
    $stream = [System.IO.File]::OpenRead($Path)
    try {
        return Get-Sha256Hex $stream
    } finally {
        $stream.Dispose()
    }
}

# Windows 10 or later on an x64 processor, and the system programs the downloads use.
function Assert-Platform {
    if ($PSVersionTable.PSVersion.Major -ge 6 -and -not $IsWindows) {
        Stop-Install 1 'On macOS and Linux, install Orchbee with curl -fsSL https://orchbee.com/install.sh | sh. Nothing was installed.' `
            '\u5728 macOS \u548c Linux \u4e0a\uff0c\u8bf7\u7528 curl -fsSL https://orchbee.com/install.sh | sh \u5b89\u88c5 Orchbee\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002'
    }
    # The processor Windows runs on, also from a 32-bit or emulated PowerShell.
    $machine = [Environment]::GetEnvironmentVariable('PROCESSOR_ARCHITECTURE', 'Machine')
    if (-not $machine) {
        $machine = $env:PROCESSOR_ARCHITEW6432
    }
    if (-not $machine) {
        $machine = $env:PROCESSOR_ARCHITECTURE
    }
    if ($machine -ne 'AMD64') {
        Stop-Install 1 'Orchbee has no build for Windows on {0}. Nothing was installed.' `
            'Orchbee \u6ca1\u6709\u9002\u7528\u4e8e {0} \u4e0a\u7684 Windows \u7684\u7248\u672c\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' $machine
    }
    if ([Environment]::OSVersion.Version.Major -lt 10) {
        Stop-Install 1 'Orchbee needs Windows 10 or later. Nothing was installed.' `
            'Orchbee \u9700\u8981 Windows 10 \u6216\u66f4\u9ad8\u7248\u672c\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002'
    }
    $system = [Environment]::GetFolderPath('System')
    $Run.Curl = Join-Path $system 'curl.exe'
    $Run.Tar = Join-Path $system 'tar.exe'
    foreach ($program in $Run.Curl, $Run.Tar) {
        if (-not (Test-Path -LiteralPath $program -PathType Leaf)) {
            Stop-Install 1 'This script needs {0}. Nothing was installed.' '\u672c\u811a\u672c\u9700\u8981 {0}\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' $program
        }
    }
}

# An Ed25519 verifier: first an OpenSSL whose `pkeyutl` supports `-rawin`, on PATH or the one Git
# for Windows carries, then Node.js 18 or later through built-in `node:crypto`. None is not fatal:
# Test-FeedSignature says so and goes on over HTTPS.
function Find-Verifier {
    $candidates = @()
    $onPath = Get-Command -Name 'openssl.exe' -CommandType Application -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($onPath) {
        $candidates += $onPath.Path
    }
    foreach ($root in @($env:ProgramW6432, $env:ProgramFiles)) {
        if ($root) {
            $candidates += Join-Path $root 'Git\mingw64\bin\openssl.exe'
            $candidates += Join-Path $root 'Git\usr\bin\openssl.exe'
        }
    }
    foreach ($candidate in $candidates) {
        if (-not (Test-Path -LiteralPath $candidate -PathType Leaf)) {
            continue
        }
        try {
            $help = Invoke-Program $candidate @('pkeyutl', '-help') -CaptureOutput -CaptureError
        } catch {
            continue
        }
        if ($help.Output -cmatch '-rawin') {
            return @{ Kind = 'openssl'; Path = $candidate }
        }
    }
    $node = Get-Command -Name 'node.exe' -CommandType Application -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($node) {
        try {
            $probe = Invoke-Program $node.Path @('-e', "const c=require('node:crypto');process.exit(typeof c.verify==='function'?0:1)") -CaptureOutput -CaptureError
            if ($probe.Code -eq 0) {
                return @{ Kind = 'node'; Path = $node.Path }
            }
        } catch {
        }
    }
    return $null
}

# The curl arguments for the proxy of one address: a loopback feed never takes one; HTTPS_PROXY or
# ALL_PROXY reach curl through the environment; otherwise the proxy Windows names for the address.
function Get-ProxyArguments([string]$Url) {
    if ($Run.Proto -eq '=http') {
        return @('--noproxy', '127.0.0.1')
    }
    if ($Run.Proto -ne '=https' -or $env:HTTPS_PROXY -or $env:ALL_PROXY) {
        return @()
    }
    try {
        $address = New-Object System.Uri $Url
        $proxy = [System.Net.WebRequest]::GetSystemWebProxy()
        if ($null -eq $proxy -or $proxy.IsBypassed($address)) {
            return @()
        }
        $through = $proxy.GetProxy($address)
        if ($null -eq $through -or $through.Equals($address) -or
            $through.Scheme -notmatch '\A(https?|socks4a?|socks5h?)\z') {
            return @()
        }
        return @('--proxy', $through.GetLeftPart([System.UriPartial]::Authority))
    } catch {
        return @()
    }
}

# Fetches $Url into $OutFile with the bounds of install.sh; Ok is curl's success and Status the
# last HTTP status, 0 for a file address.
function Invoke-Fetch([string]$Url, [string]$OutFile, [long]$Limit) {
    $arguments = @('--disable', '--silent', '--show-error', '--location', '--max-redirs', '5',
        '--proto', $Run.Proto, '--proto-redir', $Run.Proto, '--tlsv1.2', '--globoff',
        '--connect-timeout', '20', '--speed-limit', '1024', '--speed-time', '60', '--retry', '2')
    $arguments += @(Get-ProxyArguments $Url)
    $arguments += @('--max-filesize', [string]$Limit, '--output', $OutFile, '--write-out', '%{http_code}', $Url)
    $result = Invoke-Program $Run.Curl $arguments -CaptureOutput
    $status = 0
    $match = [regex]::Match($result.Output, '([0-9]{3})\s*\z')
    if ($match.Success) {
        $status = [int]$match.Groups[1].Value
    }
    return [pscustomobject]@{ Ok = ($result.Code -eq 0); Status = $status }
}

function Test-Ed25519($Verifier, [string]$KeyHex, [string]$SignatureText, [string]$SignedPath) {
    if ($Verifier.Kind -eq 'openssl') {
        $pem = "-----BEGIN PUBLIC KEY-----`n" + [Convert]::ToBase64String((ConvertFrom-Hex ($SpkiPrefix + $KeyHex))) +
            "`n-----END PUBLIC KEY-----`n"
        $pemPath = Join-Path $Run.Temporary 'pub.pem'
        [System.IO.File]::WriteAllText($pemPath, $pem, [System.Text.Encoding]::ASCII)
        $signature = [Convert]::FromBase64String($SignatureText)
        if ($signature.Length -ne 64) {
            return $false
        }
        $signaturePath = Join-Path $Run.Temporary 'sig.raw'
        [System.IO.File]::WriteAllBytes($signaturePath, $signature)
        $result = Invoke-Program $Verifier.Path @('pkeyutl', '-verify', '-pubin', '-inkey', $pemPath, '-rawin',
            '-in', $SignedPath, '-sigfile', $signaturePath) -CaptureOutput -CaptureError
        return $result.Code -eq 0
    }
    $script = "const c=require('node:crypto'),f=require('node:fs');const[k,s,p]=process.argv.slice(1);" +
        "const g=Buffer.from(s,'base64');if(g.length!==64||g.toString('base64')!==s)process.exit(1);" +
        "const key=c.createPublicKey({key:Buffer.from('$SpkiPrefix'+k,'hex'),format:'der',type:'spki'});" +
        "process.exit(c.verify(null,f.readFileSync(p),key,g)?0:1)"
    $result = Invoke-Program $Verifier.Path @('-e', $script, $KeyHex, $SignatureText, $SignedPath) -CaptureOutput -CaptureError
    return $result.Code -eq 0
}

function Stop-Malformed {
    Stop-Install 1 'The feed signature at {0}.sig is malformed. Nothing was installed.' `
        '{0}.sig \u7684\u53d1\u5e03\u6e90\u7b7e\u540d\u683c\u5f0f\u65e0\u6548\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' $Run.FeedUrl
}

# Verifies feed.json.sig over `orchbee-update-feed-v1\n` + feed.json against $ReleaseKeys (and
# $TestKeys only with ORCHBEE_INSTALL_PS1_FEED) before the feed is read or any archive downloaded.
# With no verifier it says so in one line and returns, leaving the feed trusted over HTTPS alone; a
# verifier that finds a bad signature still stops the install.
function Test-FeedSignature($Verifier) {
    $feedBytes = Read-FileBytes (Join-Path $Run.Temporary 'feed.json')
    if ($feedBytes.Length -le 0 -or $feedBytes.Length -gt $FeedLimit) {
        Stop-Install 1 'The feed document at {0} exceeds the size bound. Nothing was installed.' `
            '{0} \u7684\u53d1\u5e03\u6e90\u6587\u6863\u8d85\u51fa\u5927\u5c0f\u9650\u5236\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' $Run.FeedUrl
    }
    if ($null -eq $Verifier) {
        Write-Say 'The feed signature could not be checked: this machine has neither OpenSSL 3 with Ed25519 support nor Node.js 18 or later. Continuing over HTTPS; orchbee install still verifies the signed release.' `
            '\u65e0\u6cd5\u6821\u9a8c\u53d1\u5e03\u6e90\u7b7e\u540d\uff1a\u8fd9\u53f0\u673a\u5668\u65e2\u6ca1\u6709\u652f\u6301 Ed25519 \u7684 OpenSSL 3\uff0c\u4e5f\u6ca1\u6709 Node.js 18 \u6216\u66f4\u9ad8\u7248\u672c\u3002\u5c06\u901a\u8fc7 HTTPS \u7ee7\u7eed\uff1borchbee install \u4ecd\u4f1a\u6821\u9a8c\u5df2\u7b7e\u540d\u7684\u53d1\u5e03\u3002'
        return
    }
    $signatureBytes = Read-FileBytes (Join-Path $Run.Temporary 'feed.json.sig')
    if ($signatureBytes.Length -le 0 -or $signatureBytes.Length -gt $SignatureLimit -or
        [Array]::IndexOf($signatureBytes, [byte]0) -ge 0) {
        Stop-Malformed
    }
    $flat = [regex]::Replace([System.Text.Encoding]::UTF8.GetString($signatureBytes), "[`r`n`t]", ' ')
    $list = ''
    foreach ($pattern in @(
            '\A *\{ *"signatures" *: *\[ *(.*) *\] *\} *\z'
            '\A *\{ *"signatures" *: *\[ *(.*) *\] *, *"extensions" *: *\{ *\} *\} *\z'
            '\A *\{ *"extensions" *: *\{ *\} *, *"signatures" *: *\[ *(.*) *\] *\} *\z')) {
        $match = [regex]::Match($flat, $pattern)
        if ($match.Success) {
            $list = $match.Groups[1].Value
            break
        }
    }
    if (-not $list) {
        Stop-Malformed
    }
    $entries = @([regex]::Replace($list, '\} *, *\{', "}`n{").Split("`n"))
    if ($entries.Count -gt 4) {
        Stop-Malformed
    }
    $permutations = @('{K,A,S}', '{K,S,A}', '{A,K,S}', '{A,S,K}', '{S,K,A}', '{S,A,K}')
    $parsed = @()
    foreach ($entry in $entries) {
        $keyId = [regex]::Match($entry, '"keyId" *: *"([0-9a-f]{16})"')
        $signature = [regex]::Match($entry, '"signature" *: *"([A-Za-z0-9+/]{85}[AQgw]==)"')
        if (-not $keyId.Success -or -not $signature.Success) {
            Stop-Malformed
        }
        $skeleton = ([regex]'"keyId" *: *"[0-9a-f]{16}"').Replace($entry, 'K', 1)
        $skeleton = ([regex]'"algorithm" *: *"ed25519"').Replace($skeleton, 'A', 1)
        $skeleton = ([regex]'"signature" *: *"[A-Za-z0-9+/]{85}[AQgw]=="').Replace($skeleton, 'S', 1)
        if ($permutations -cnotcontains $skeleton.Replace(' ', '')) {
            Stop-Malformed
        }
        $parsed += [pscustomobject]@{ KeyId = $keyId.Groups[1].Value; Signature = $signature.Groups[1].Value }
    }

    $trusted = @($ReleaseKeys)
    if ($TestFeed) {
        $trusted += $TestKeys
    }
    $prefix = [System.Text.Encoding]::ASCII.GetBytes($FeedDomain)
    $signed = New-Object byte[] ($prefix.Length + $feedBytes.Length)
    [Array]::Copy($prefix, 0, $signed, 0, $prefix.Length)
    [Array]::Copy($feedBytes, 0, $signed, $prefix.Length, $feedBytes.Length)
    $signedPath = Join-Path $Run.Temporary 'feed.signed'
    [System.IO.File]::WriteAllBytes($signedPath, $signed)

    $named = $false
    foreach ($entry in $parsed) {
        foreach ($key in $trusted) {
            if ($key -cnotmatch '\A[0-9a-f]{64}\z' -or
                (Get-Sha256Hex (ConvertFrom-Hex $key)).Substring(0, 16) -cne $entry.KeyId) {
                continue
            }
            $named = $true
            if (Test-Ed25519 $Verifier $key $entry.Signature $signedPath) {
                return
            }
        }
    }
    if ($named) {
        Stop-Install 1 'The feed signature at {0}.sig did not verify. Nothing was installed.' `
            '{0}.sig \u7684\u53d1\u5e03\u6e90\u7b7e\u540d\u9a8c\u8bc1\u5931\u8d25\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' $Run.FeedUrl
    }
    Stop-Install 1 'The feed at {0} is not signed by a trusted Orchbee release key. Nothing was installed.' `
        '{0} \u7684\u53d1\u5e03\u6e90\u672a\u7531\u53d7\u4fe1\u4efb\u7684 Orchbee \u53d1\u5e03\u5bc6\u94a5\u7b7e\u540d\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' $Run.FeedUrl
}

# The release the feed names: its version and its .zip archive's address, size and SHA-256.
function Read-Feed([string]$Wanted) {
    $feed = [System.Text.Encoding]::UTF8.GetString((Read-FileBytes (Join-Path $Run.Temporary 'feed.json')))
    $head = '{"schemaVersion":1,"product":"orchbee","channel":"stable","platform":"' + $Platform + '","version":"'
    if (-not $feed.StartsWith($head, [StringComparison]::Ordinal)) {
        Stop-Install 1 '{0} is not a feed document of the stable channel for {1}. Nothing was installed.' `
            '{0} \u4e0d\u662f {1} \u7a33\u5b9a\u901a\u9053\u7684\u53d1\u5e03\u6e90\u6587\u6863\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' @($Run.FeedUrl, $Platform)
    }
    $fields = [regex]::Match($feed, '\A\{"schemaVersion":1,"product":"orchbee","channel":"stable","platform":"[a-z0-9_-]*","version":"([0-9A-Za-z.-]*)","buildId":"[A-Za-z0-9._+-]*","manifest":\{"sha256":"[0-9a-f]{64}"\},"archive":\{"format":"zip","url":"([^"]*)","size":([0-9]{1,10}),"sha256":"([0-9a-f]{64})"\}')
    $size = 0
    if ($fields.Success) {
        $size = [long]$fields.Groups[3].Value
    }
    if ($size -lt 1 -or $size -gt $ArchiveLimit) {
        Stop-Install 1 'The feed document at {0} names no .zip archive this script can read. Nothing was installed.' `
            '{0} \u7684\u53d1\u5e03\u6e90\u6587\u6863\u6ca1\u6709\u7ed9\u51fa\u672c\u811a\u672c\u80fd\u8bfb\u53d6\u7684 .zip \u5f52\u6863\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' $Run.FeedUrl
    }
    $version = $fields.Groups[1].Value
    if ($Wanted -and $Wanted -cne $version) {
        Stop-Install 1 'The feed names version {0}, not {1}. Nothing was installed.' `
            '\u53d1\u5e03\u6e90\u7ed9\u51fa\u7684\u7248\u672c\u662f {0}\uff0c\u4e0d\u662f {1}\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' @($version, $Wanted)
    }
    return [pscustomobject]@{
        Version = $version
        Url = $fields.Groups[2].Value
        Size = $size
        Sha256 = $fields.Groups[4].Value
    }
}

# An address the feed names: absolute, or with the test feed only, a path beside the feed.
function Resolve-ArchiveUrl([string]$Address) {
    if ($Address.StartsWith('https://', [StringComparison]::Ordinal)) {
        if ($Address -cnotmatch '\A[A-Za-z0-9._~:/%+=@-]*\z') {
            Stop-Install 1 'The feed names an archive address this script does not accept. Nothing was installed.' `
                '\u53d1\u5e03\u6e90\u7ed9\u51fa\u7684\u5f52\u6863\u5730\u5740\u4e0d\u88ab\u63a5\u53d7\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002'
        }
        if ($Run.Proto -ne '=https') {
            Stop-Install 1 'A test feed must name its archive beside the feed. Nothing was installed.' `
                '\u6d4b\u8bd5\u53d1\u5e03\u6e90\u5fc5\u987b\u628a\u5f52\u6863\u653e\u5728\u53d1\u5e03\u6e90\u65c1\u8fb9\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002'
        }
        return $Address
    }
    if ($Address -cnotmatch '\A[A-Za-z0-9._/-]+\z' -or $Address -cmatch '(\A|/)\.\.(/|\z)') {
        Stop-Install 1 'The feed names an archive address this script does not accept. Nothing was installed.' `
            '\u53d1\u5e03\u6e90\u7ed9\u51fa\u7684\u5f52\u6863\u5730\u5740\u4e0d\u88ab\u63a5\u53d7\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002'
    }
    if (-not $TestFeed) {
        Stop-Install 1 'The feed names its archive by a relative path, which only a test feed may do. Nothing was installed.' `
            '\u53d1\u5e03\u6e90\u7528\u76f8\u5bf9\u8def\u5f84\u7ed9\u51fa\u5f52\u6863\uff0c\u53ea\u6709\u6d4b\u8bd5\u53d1\u5e03\u6e90\u53ef\u4ee5\u8fd9\u6837\u505a\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002'
    }
    return $Run.FeedUrl.Substring(0, $Run.FeedUrl.LastIndexOf('/')) + '/' + $Address
}

# Downloads the archive the feed names, checks it against the feed and unpacks it; returns the
# path of the Client in its release folder.
function Get-ReleaseClient($Feed) {
    $url = Resolve-ArchiveUrl $Feed.Url
    $name = $url.Substring($url.LastIndexOf('/') + 1)
    $suffix = '-' + $Feed.Version + '-' + $Platform + '.zip'
    $stem = ''
    if ($name.EndsWith($suffix, [StringComparison]::Ordinal)) {
        $stem = $name.Substring(0, $name.Length - $suffix.Length)
    }
    if ($stem -cnotmatch '\A[A-Za-z0-9_-]+\z') {
        Stop-Install 1 'The feed names {0}, which is not the archive of {1} for {2}. Nothing was installed.' `
            '\u53d1\u5e03\u6e90\u7ed9\u51fa\u7684 {0} \u4e0d\u662f {2} \u7684 {1} \u5f52\u6863\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' @($name, $Feed.Version, $Platform)
    }
    Write-Say 'Downloading Orchbee {0} for {1}...' '\u6b63\u5728\u4e0b\u8f7d\u9002\u7528\u4e8e {1} \u7684 Orchbee {0}...' @($Feed.Version, $Platform)
    $archive = Join-Path $Run.Temporary $name
    $fetched = Invoke-Fetch $url $archive $Feed.Size
    if (-not $fetched.Ok) {
        Stop-Install 10 'Could not download {0} from {1}. Check the connection and run this again. Nothing was installed.' `
            '\u65e0\u6cd5\u4ece {1} \u4e0b\u8f7d{0}\u3002\u8bf7\u68c0\u67e5\u7f51\u7edc\u540e\u91cd\u65b0\u8fd0\u884c\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' @($name, $url)
    }
    if ($fetched.Status -ne 200 -and $fetched.Status -ne 0) {
        Stop-Install 10 '{0} answered {1}. Nothing was installed.' '{0} \u8fd4\u56de\u4e86 {1}\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' @($url, $fetched.Status)
    }
    if (-not (Test-Path -LiteralPath $archive -PathType Leaf) -or (Get-Item -LiteralPath $archive).Length -ne $Feed.Size -or
        (Get-FileSha256Hex $archive) -cne $Feed.Sha256) {
        Stop-Install 1 '{0} does not match the size and SHA-256 the feed names. Nothing was installed.' `
            '{0} \u4e0e\u53d1\u5e03\u6e90\u7ed9\u51fa\u7684\u5927\u5c0f\u548c SHA-256 \u4e0d\u7b26\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' $name
    }
    $unpacked = Join-Path $Run.Temporary 'unpacked'
    [void][System.IO.Directory]::CreateDirectory($unpacked)
    $unpack = Invoke-Program $Run.Tar @('-x', '-f', $archive, '-C', $unpacked)
    if ($unpack.Code -ne 0) {
        Stop-Install 1 'Could not unpack {0}. Nothing was installed.' '\u65e0\u6cd5\u89e3\u538b {0}\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' $name
    }
    $client = Join-Path (Join-Path $unpacked ($stem + '-' + $Feed.Version + '-' + $Platform)) ($stem + '.exe')
    if (-not (Test-Path -LiteralPath $client -PathType Leaf)) {
        Stop-Install 1 '{0} holds no runnable {1}. Nothing was installed.' '{0} \u4e2d\u6ca1\u6709\u53ef\u8fd0\u884c\u7684 {1}\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' `
            @($name, ($stem + '.exe'))
    }
    return $client
}

# Runs the release's own install, which reports what it did; returns its exit code.
function Start-Client([string]$Client, [string[]]$ClientArguments) {
    try {
        $result = Invoke-Program $Client $ClientArguments
    } catch {
        Stop-Install 1 'Could not start {0}: {1} Nothing was installed.' '\u65e0\u6cd5\u542f\u52a8 {0}\uff1a{1} \u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' `
            @($Client, $_.Exception.Message)
    }
    return $result.Code
}

function New-TemporaryFolder {
    try {
        $base = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath())
        for ($attempt = 0; $attempt -lt 8; $attempt += 1) {
            $path = Join-Path $base ('orchbee-install.' + [System.IO.Path]::GetRandomFileName().Replace('.', ''))
            if (-not (Test-Path -LiteralPath $path)) {
                [void][System.IO.Directory]::CreateDirectory($path)
                return $path
            }
        }
    } catch {
    }
    Stop-Install 1 'Could not create a temporary folder. Nothing was installed.' '\u65e0\u6cd5\u521b\u5efa\u4e34\u65f6\u6587\u4ef6\u5939\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002'
}

# Removes the temporary folder by its \\?\ form, which also reaches the unpacked files whose paths
# pass 260 characters, out of reach of Windows PowerShell 5.1 otherwise; a file still held, as
# while it is scanned, gets a few retries.
function Remove-TemporaryFolder([string]$Path) {
    $long = '\\?\' + $Path
    if ($Path.StartsWith('\\', [StringComparison]::Ordinal)) {
        $long = '\\?\UNC\' + $Path.Substring(2)
    }
    for ($attempt = 0; $attempt -lt 5 -and [System.IO.Directory]::Exists($Path); $attempt += 1) {
        try {
            Remove-Item -LiteralPath $long -Recurse -Force -ErrorAction Stop
        } catch {
            Start-Sleep -Milliseconds 200
        }
    }
}

function Install-Orchbee($Options) {
    $wanted = $Options.Version
    Assert-Platform
    $verifier = Find-Verifier

    if ($TestFeed) {
        if ($TestFeed.StartsWith('https://', [StringComparison]::Ordinal)) {
            $Run.Proto = '=https'
        } elseif ($TestFeed -cmatch '\Ahttp://127\.0\.0\.1:[0-9]+/') {
            $Run.Proto = '=http'
        } elseif ($TestFeed.StartsWith('file:///', [StringComparison]::Ordinal)) {
            $Run.Proto = '=file'
        } else {
            $Run.Proto = ''
        }
        if (-not $Run.Proto -or $TestFeed -match '["\s]') {
            Stop-Install 1 'ORCHBEE_INSTALL_PS1_FEED must be an HTTPS, loopback HTTP or file address.' `
                'ORCHBEE_INSTALL_PS1_FEED \u5fc5\u987b\u662f HTTPS\u3001\u672c\u673a HTTP \u6216 file \u5730\u5740\u3002'
        }
        $Run.FeedUrl = $TestFeed
    } elseif ($wanted) {
        $Run.FeedUrl = $ReleaseRoot + '/v' + $wanted + '/orchbee-' + $wanted + '-' + $Platform + '.feed.json'
    } else {
        $Run.FeedUrl = $FeedRoot + '/' + $Platform + '/feed.json'
    }

    $Run.Temporary = New-TemporaryFolder
    $fetched = Invoke-Fetch $Run.FeedUrl (Join-Path $Run.Temporary 'feed.json') $FeedLimit
    if (-not $fetched.Ok) {
        Stop-Install 10 'Could not download the feed document from {0}. Check the connection and run this again. Nothing was installed.' `
            '\u65e0\u6cd5\u4ece {0} \u4e0b\u8f7d\u53d1\u5e03\u6e90\u6587\u6863\u3002\u8bf7\u68c0\u67e5\u7f51\u7edc\u540e\u91cd\u65b0\u8fd0\u884c\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' $Run.FeedUrl
    }
    if ($fetched.Status -eq 404) {
        if ($wanted) {
            Stop-Install 1 'Orchbee {0} has no release for {1}. Nothing was installed.' `
                'Orchbee {0} \u6ca1\u6709\u9002\u7528\u4e8e {1} \u7684\u53d1\u5e03\u7248\u672c\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' @($wanted, $Platform)
        }
        Stop-Install 1 'Orchbee has no release for {0} yet. Nothing was installed.' `
            'Orchbee \u8fd8\u6ca1\u6709\u9002\u7528\u4e8e {0} \u7684\u53d1\u5e03\u7248\u672c\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' $Platform
    }
    if ($fetched.Status -ne 200 -and $fetched.Status -ne 0) {
        Stop-Install 10 '{0} answered {1}. Nothing was installed.' '{0} \u8fd4\u56de\u4e86 {1}\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' @($Run.FeedUrl, $fetched.Status)
    }
    $fetched = Invoke-Fetch ($Run.FeedUrl + '.sig') (Join-Path $Run.Temporary 'feed.json.sig') $SignatureLimit
    if (-not $fetched.Ok) {
        Stop-Install 10 'Could not download the feed signature from {0}.sig. Check the connection and run this again. Nothing was installed.' `
            '\u65e0\u6cd5\u4ece {0}.sig \u4e0b\u8f7d\u53d1\u5e03\u6e90\u7b7e\u540d\u3002\u8bf7\u68c0\u67e5\u7f51\u7edc\u540e\u91cd\u65b0\u8fd0\u884c\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' $Run.FeedUrl
    }
    if ($fetched.Status -ne 200 -and $fetched.Status -ne 0) {
        Stop-Install 10 '{0}.sig answered {1}. Nothing was installed.' '{0}.sig \u8fd4\u56de\u4e86 {1}\u3002\u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' @($Run.FeedUrl, $fetched.Status)
    }
    Test-FeedSignature $verifier
    $feed = Read-Feed $wanted
    $client = Get-ReleaseClient $feed

    $clientArguments = @('install')
    if ($Options.NoPath) {
        $clientArguments += '--no-path'
    }
    $code = Start-Client $client $clientArguments
    if ($code -ne 0) {
        Stop-Install $code 'orchbee install exited {0}; see its message above.' 'orchbee install \u4ee5 {0} \u9000\u51fa\uff0c\u539f\u56e0\u89c1\u4e0a\u65b9\u4fe1\u606f\u3002' $code
    }
}

$Outcome = @{ Code = 1; Ended = $false }
try {
    $options = Read-Options $Arguments
    if ($options.Help) {
        Write-Host (Get-Usage)
    } else {
        Install-Orchbee $options
    }
    $Outcome.Code = 0
    $Outcome.Ended = $true
} catch {
    $failure = $_.TargetObject
    if ($null -ne $failure -and $null -ne $failure.PSObject.Properties['OrchbeeInstallCode']) {
        $Outcome.Code = $failure.OrchbeeInstallCode
        $host.UI.WriteErrorLine($failure.Line)
    } else {
        $Outcome.Code = 1
        $host.UI.WriteErrorLine((Get-Text 'The install stopped: {0} Nothing was installed.' `
                    '\u5b89\u88c5\u5df2\u505c\u6b62\uff1a{0} \u672a\u5b89\u88c5\u4efb\u4f55\u5185\u5bb9\u3002' $_.Exception.Message))
    }
    $Outcome.Ended = $true
} finally {
    # After Ctrl+C the script ends here, past every catch.
    if (-not $Outcome.Ended) {
        $global:LASTEXITCODE = 130
    }
    if ($Run.Temporary) {
        Remove-TemporaryFolder $Run.Temporary
    }
}
$global:LASTEXITCODE = $Outcome.Code
if ($AsFile) {
    exit $Outcome.Code
}
} $args
