import dns from "dns";
import type { Express } from "express";
import { decodePowerShellRows, decodePowerShellValues, runFileBuffer, runPowerShell } from "../core/exec";
import { updateDiagnosticReport, writeLogFile } from "../core/logs";
import { checkInternetStatus, isAdmin } from "../core/os";

async function checkDnsResolution(): Promise<boolean> {
  return new Promise((resolve) => {
    dns.lookup("www.msftconnecttest.com", (err) => resolve(!err));
  });
}

async function collectNetworkDiagnostics() {
  const [internetStatus, dnsWorking] = await Promise.all([checkInternetStatus(), checkDnsResolution()]);

  if (process.platform !== "win32") {
    return {
      isWindows: false,
      isAdmin: false,
      internetStatus,
      dnsWorking,
      adapters: [],
      ipv4Address: "Unavailable",
      gateway: "Unavailable",
      dnsServers: [],
      dhcpEnabled: false,
      proxyEnabled: false,
      proxyServer: "",
      diagnosisCode: internetStatus === "Connected" ? "ok" : "offline",
    };
  }

  const ps = [
    "$configs=@(Get-WmiObject -Class Win32_NetworkAdapterConfiguration -Filter 'IPEnabled=True');",
    "$ips=@();$gws=@();$dnss=@();$adapters=@();$dhcp=$false;",
    "foreach($c in $configs){",
    "  $cIps=@();foreach($ip in @($c.IPAddress)){if($ip -match '^\\d{1,3}(\\.\\d{1,3}){3}$' -and $ip -ne '127.0.0.1'){$cIps+=$ip;$ips+=$ip}};",
    "  $cGw=@($c.DefaultIPGateway|Where-Object{$_});$gws+=$cGw;",
    "  $cDns=@($c.DNSServerSearchOrder|Where-Object{$_});$dnss+=$cDns;",
    "  if($c.DHCPEnabled){$dhcp=$true};",
    "  if($cIps.Count -gt 0){$adapters+=($c.Description+' ['+($cIps -join ', ')+']')}",
    "};",
    "$proxyEnabled=$false;$proxyServer='';",
    "try{$p=Get-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings' -ErrorAction SilentlyContinue;if($p.ProxyEnable -eq 1){$proxyEnabled=$true;$proxyServer=[string]$p.ProxyServer}}catch{};",
    "$values=@(($ips -join ', '),($gws -join ', '),($dnss -join ', '),($adapters -join ' ;; '),$dhcp,$proxyEnabled,$proxyServer);",
    "foreach($v in $values){if($null -eq $v -or [string]$v -eq ''){$v='__EMPTY__'};[Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$v)))}",
  ].join("");

  const f = decodePowerShellValues((await runPowerShell(ps, 20000)).stdout, 7);
  const ipv4List = (f[0] || "").split(/,\s*/).filter(Boolean);
  const gwList = (f[1] || "").split(/,\s*/).filter(Boolean);
  const dnsList = Array.from(new Set((f[2] || "").split(/,\s*/).filter(Boolean)));
  const adapters = (f[3] || "").split(" ;; ").filter(Boolean);
  const dhcpEnabled = f[4].toLowerCase() === "true";
  const proxyEnabled = f[5].toLowerCase() === "true";
  const proxyServer = f[6] || "";

  let diagnosisCode = "ok";
  if (ipv4List.length === 0) {
    diagnosisCode = "no_ip";
  } else if (ipv4List.every((ip) => ip.startsWith("169.254."))) {
    diagnosisCode = "apipa_no_dhcp";
  } else if (gwList.length === 0) {
    diagnosisCode = "no_gateway";
  } else if (internetStatus === "Offline") {
    diagnosisCode = proxyEnabled ? "proxy_or_offline" : "offline";
  } else if (!dnsWorking) {
    diagnosisCode = "dns_failed";
  } else if (internetStatus === "Limited") {
    diagnosisCode = "limited";
  }

  const admin = await isAdmin();
  updateDiagnosticReport({
    network: {
      timestamp: new Date().toISOString(),
      internetStatus,
      ipv4: ipv4List.join(", ") || "None",
      gateway: gwList.join(", ") || "None",
      dns: dnsList.join(", ") || "Auto",
      diagnosis: diagnosisCode,
    },
  });

  return {
    isWindows: true,
    isAdmin: admin,
    internetStatus,
    dnsWorking,
    adapters,
    ipv4Address: ipv4List.join(", ") || "Not assigned",
    gateway: gwList.join(", ") || "None",
    dnsServers: dnsList,
    dhcpEnabled,
    proxyEnabled,
    proxyServer,
    diagnosisCode,
  };
}

export function registerNetworkRoutes(app: Express): void {
  app.get("/api/network/diagnostics", async (_req, res) => {
    try {
      const data = await collectNetworkDiagnostics();
      res.json({ success: true, data });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
    }
  });

  app.post("/api/network/repair", async (req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Network repair requires a Windows host." });
    }
    const mode = req.body?.mode === "full" ? "full" : "quick";
    const disableProxy = req.body?.disableProxy === true;
    const admin = await isAdmin();
    if (mode === "full" && !admin) {
      return res.status(403).json({ success: false, error: "Administrator privileges are required for full stack reset." });
    }

    const steps: Array<{ step: string; command: string; success: boolean; output: string }> = [];
    const runStep = async (step: string, exe: string, args: string[]) => {
      try {
        const r = await runFileBuffer(exe, args, { timeout: 60000 });
        steps.push({
          step,
          command: `${exe} ${args.join(" ")}`,
          success: r.exitCode === 0,
          output: [r.stdout, r.stderr].filter(Boolean).join("\n").trim(),
        });
      } catch (err) {
        steps.push({ step, command: `${exe} ${args.join(" ")}`, success: false, output: String(err) });
      }
    };

    await runStep("Flush DNS cache", "ipconfig.exe", ["/flushdns"]);
    await runStep("Release DHCP lease", "ipconfig.exe", ["/release"]);
    await runStep("Renew DHCP lease", "ipconfig.exe", ["/renew"]);

    if (mode === "full") {
      await runStep("Reset Winsock catalog", "netsh.exe", ["winsock", "reset"]);
      await runStep("Reset TCP/IP stack", "netsh.exe", ["int", "ip", "reset"]);
    }

    if (disableProxy) {
      try {
        await runPowerShell(
          "Set-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings' -Name ProxyEnable -Value 0",
          15000
        );
        steps.push({ step: "Disable Windows Proxy", command: "Set-ItemProperty ProxyEnable=0", success: true, output: "Proxy disabled." });
      } catch (err) {
        steps.push({ step: "Disable Windows Proxy", command: "Set-ItemProperty ProxyEnable=0", success: false, output: String(err) });
      }
    }

    const after = await collectNetworkDiagnostics();
    writeLogFile(
      new Date().toISOString().slice(0, 10) + "_network_repair.log",
      `Network Repair (${mode})\n` + steps.map((s) => `${s.step}: ${s.success ? "OK" : "FAIL"}\n${s.output}`).join("\n---\n")
    );

    res.json({
      success: steps.every((s) => s.success),
      rebootRecommended: mode === "full",
      steps,
      diagnostics: after,
    });
  });

  app.get("/api/network/sharing/status", async (_req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Network sharing diagnostics require a Windows host." });
    }
    try {
      const ps = [
        "$ErrorActionPreference='Stop';",
        "function EmitRow([object[]]$values){$parts=@();foreach($value in $values){if($null -eq $value -or [string]$value -eq ''){$value='__EMPTY__'};$parts += [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value))};[Console]::Out.WriteLine(($parts -join '|'))};",
        "function ReadFirewallProfile($profileName){try{$key='HKLM:\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters\\FirewallPolicy\\'+$profileName;$value=(Get-ItemProperty -Path $key -Name EnableFirewall -ErrorAction Stop).EnableFirewall;if($value -eq 1){return 'On'}else{return 'Off'}}catch{return 'Unknown'}};",
        "$os=Get-WmiObject -Class Win32_OperatingSystem;",
        "$ips=@();$gateways=@();",
        "$configs=Get-WmiObject -Class Win32_NetworkAdapterConfiguration -Filter 'IPEnabled=True';",
        "foreach($config in $configs){foreach($ip in @($config.IPAddress)){if($ip -match '^\\d{1,3}(\\.\\d{1,3}){3}$' -and $ip -notlike '169.254.*' -and $ip -ne '127.0.0.1'){$ips+=$ip}};foreach($gw in @($config.DefaultIPGateway)){if($gw){$gateways+=$gw}}};",
        "$category='Unavailable';",
        "if(Get-Command Get-NetConnectionProfile -ErrorAction SilentlyContinue){try{$profile=Get-NetConnectionProfile|Where-Object{$_.IPv4Connectivity -ne 'Disconnected'}|Select-Object -First 1;if($profile){$category=[string]$profile.NetworkCategory}}catch{}};",
        "EmitRow @('META',$env:COMPUTERNAME,$os.Caption,$os.OSArchitecture,($ips -join ', '),($gateways -join ', '),(ReadFirewallProfile 'DomainProfile'),(ReadFirewallProfile 'StandardProfile'),(ReadFirewallProfile 'PublicProfile'),$category);",
        "$names=@('LanmanServer','LanmanWorkstation','FDResPub','fdPHost','SSDPSRV');",
        "foreach($name in $names){$service=Get-WmiObject -Class Win32_Service -Filter (\"Name='\"+$name+\"'\");if($service){EmitRow @('SERVICE',$service.Name,$service.State,$service.StartMode,$service.DisplayName,'','','','','')}else{EmitRow @('SERVICE',$name,'NotInstalled','Unknown',$name,'','','','','')}};",
        "try{foreach($sh in @(Get-WmiObject -Class Win32_Share|Where-Object{$_.Type -eq 0 -and -not $_.Name.EndsWith('$')})){EmitRow @('SHARE',$sh.Name,$sh.Path,$sh.Description,'','','','','','')}}catch{};",
      ].join("");

      const rows = decodePowerShellRows((await runPowerShell(ps, 30000)).stdout, 10);
      const meta = rows.find((row) => row[0] === "META");
      if (!meta) throw new Error("Windows returned incomplete network-sharing information.");
      const services = rows
        .filter((row) => row[0] === "SERVICE")
        .map((row) => ({
          name: row[1],
          displayName: row[4] || row[1],
          status: row[2] === "Running" ? "Running" : row[2] === "NotInstalled" ? "NotInstalled" : "Stopped",
          startupType: row[3] === "Auto" ? "Automatic" : row[3] === "Disabled" ? "Disabled" : row[3] === "Manual" ? "Manual" : "Unknown",
        }));
      const shares = rows
        .filter((row) => row[0] === "SHARE")
        .map((row) => ({ name: row[1], path: row[2], description: row[3] }));

      const allRunning = services.filter((s) => s.status !== "NotInstalled").every((s) => s.status === "Running");
      updateDiagnosticReport({
        sharing: {
          timestamp: new Date().toISOString(),
          status: allRunning ? "Ready" : "Needs setup",
          networkCategory: meta[9] || "Unknown",
        },
      });

      res.json({
        success: true,
        data: {
          available: true,
          computerName: meta[1] || "",
          windowsVersion: meta[2] || "",
          architecture: meta[3] || "",
          isAdmin: await isAdmin(),
          ipv4Addresses: (meta[4] || "").split(/,\s*/).filter(Boolean),
          gateways: (meta[5] || "").split(/,\s*/).filter(Boolean),
          firewallProfiles: { domain: meta[6] || "Unknown", private: meta[7] || "Unknown", public: meta[8] || "Unknown" },
          networkCategory: meta[9] || "Unknown",
          services,
          shares,
        },
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
    }
  });

  app.post("/api/network/sharing/enable", async (req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, message: "Network sharing setup requires a Windows host.", results: [] });
    }
    if (req.body?.confirmedTrustedNetwork !== true) {
      return res.status(400).json({ success: false, message: "Confirm that this is a trusted home or office LAN first.", results: [] });
    }
    if (!(await isAdmin())) {
      return res.status(403).json({ success: false, message: "Administrator privileges are required.", results: [] });
    }
    const switchPublicToPrivate = req.body?.switchPublicToPrivate === true;

    try {
      const profileCheck = await runPowerShell(
        "$category='Unavailable';if(Get-Command Get-NetConnectionProfile -ErrorAction SilentlyContinue){$p=Get-NetConnectionProfile|Where-Object{$_.IPv4Connectivity -ne 'Disconnected'}|Select-Object -First 1;if($p){$category=[string]$p.NetworkCategory}};[Console]::Out.WriteLine($category)",
        30000
      );
      const currentCategory = profileCheck.stdout.trim();
      const preResults: Array<{ type: string; name: string; status: string; details: string }> = [];

      if (currentCategory.toLowerCase() === "public") {
        if (!switchPublicToPrivate) {
          return res.status(400).json({
            success: false,
            message: "The active network is Public. Enable the option to switch this trusted LAN to Private, or change it in Windows Settings.",
            results: [],
          });
        }
        await runPowerShell(
          "Get-NetConnectionProfile|Where-Object{$_.IPv4Connectivity -ne 'Disconnected'}|Set-NetConnectionProfile -NetworkCategory Private -ErrorAction Stop",
          30000
        );
        preResults.push({
          type: "PROFILE",
          name: "Network Profile",
          status: "OK",
          details: "Switched active trusted LAN profile from Public to Private.",
        });
      }

      const ps = [
        "$ErrorActionPreference='Continue';",
        "function EmitRow([object[]]$values){$parts=@();foreach($value in $values){if($null -eq $value -or [string]$value -eq ''){$value='__EMPTY__'};$parts += [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value))};[Console]::Out.WriteLine(($parts -join '|'))};",
        "function EnsureService($name,$startup){try{$service=Get-WmiObject -Class Win32_Service -Filter (\"Name='\"+$name+\"'\");if(!$service){EmitRow @('SERVICE',$name,'SKIPPED','Not installed');return};if($service.StartMode -eq 'Disabled' -or ($startup -eq 'Automatic' -and $service.StartMode -ne 'Auto') -or ($startup -eq 'Manual' -and $service.StartMode -ne 'Manual')){Set-Service -Name $name -StartupType $startup -ErrorAction Stop};if((Get-Service -Name $name -ErrorAction Stop).Status -ne 'Running'){Start-Service -Name $name -ErrorAction Stop};$state=[string](Get-Service -Name $name -ErrorAction Stop).Status;EmitRow @('SERVICE',$name,$state,('Startup: '+$startup))}catch{EmitRow @('SERVICE',$name,'ERROR',$_.Exception.Message)}};",
        "EnsureService 'LanmanServer' 'Automatic';EnsureService 'LanmanWorkstation' 'Automatic';EnsureService 'FDResPub' 'Automatic';EnsureService 'fdPHost' 'Manual';EnsureService 'SSDPSRV' 'Manual';",
        "$rules=@(@('Trust Key Share SMB TCP 445','TCP','445'),@('Trust Key Share NetBIOS TCP 139','TCP','139'),@('Trust Key Share NetBIOS UDP 137','UDP','137'),@('Trust Key Share NetBIOS UDP 138','UDP','138'),@('Trust Key Discovery WS UDP 3702','UDP','3702'),@('Trust Key Discovery WSD TCP 5357','TCP','5357'),@('Trust Key Discovery WSD TCP 5358','TCP','5358'),@('Trust Key Discovery SSDP UDP 1900','UDP','1900'));",
        "foreach($rule in $rules){$ruleName=[string]$rule[0];try{& netsh.exe advfirewall firewall delete rule ('name='+$ruleName) 2>$null | Out-Null;& netsh.exe advfirewall firewall add rule ('name='+$ruleName) 'dir=in' 'action=allow' ('protocol='+$rule[1]) ('localport='+$rule[2]) 'profile=private,domain' 'enable=yes' | Out-Null;if($LASTEXITCODE -ne 0){throw ('netsh code '+$LASTEXITCODE)};EmitRow @('RULE',$ruleName,'OK','Private & Domain profiles')}catch{EmitRow @('RULE',$ruleName,'ERROR',$_.Exception.Message)}};",
      ].join("");

      const rows = decodePowerShellRows((await runPowerShell(ps, 180000)).stdout, 4);
      const results = [...preResults, ...rows.map((row) => ({ type: row[0], name: row[1], status: row[2], details: row[3] }))];
      const failures = results.filter((result) => result.status === "ERROR");

      writeLogFile(
        new Date().toISOString().slice(0, 10) + "_network_sharing.log",
        `Enable Network Sharing\nFailures: ${failures.length}\n${JSON.stringify(results, null, 2)}`
      );

      res.json({
        success: failures.length === 0,
        message:
          failures.length === 0
            ? "Network sharing services and Private/Domain firewall rules were enabled."
            : "Sharing setup completed with some errors. Review failed items below.",
        results,
      });
    } catch (e: any) {
      res.status(500).json({
        success: false,
        message: "Could not configure network sharing.",
        results: [{ type: "SYSTEM", name: "PowerShell", status: "ERROR", details: e?.stderr || e?.message || String(e) }],
      });
    }
  });
}
