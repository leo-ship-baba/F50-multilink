using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class F50 : Form {
    const int MaxResponseBytes = 8 * 1024 * 1024;
    readonly WebView2 view = new WebView2();
    readonly string appDataDir = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "F50-multilink"
    );
    readonly string profile;
    readonly string windowCfg;
    static readonly CookieContainer cookies = new CookieContainer();
    static readonly HttpClient http = CreateHttpClient();
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = MaxResponseBytes };

    TcpListener listener;
    System.Windows.Forms.Timer shareTimer = new System.Windows.Forms.Timer { Interval = 300000 };
    System.Windows.Forms.Timer netDebounce = new System.Windows.Forms.Timer { Interval = 1500 };
    byte[] shareBytes;
    string shareMime = "text/html; charset=utf-8";
    string shareFileName = "";
    string plainHtml;

    static HttpClient CreateHttpClient() {
        ServicePointManager.DefaultConnectionLimit = 8;
        ServicePointManager.Expect100Continue = false;
        var handler = new HttpClientHandler {
            UseProxy = false,
            Proxy = null,
            UseCookies = true,
            CookieContainer = cookies,
            AllowAutoRedirect = false,
            AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate
        };
        var c = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(30) };
        c.DefaultRequestHeaders.ConnectionClose = false;
        return c;
    }

    static string Resource(string id) {
        using (var sr = new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream(id), Encoding.UTF8))
            return sr.ReadToEnd();
    }

    static bool IsPrivate(IPAddress a) {
        if (a == null || a.AddressFamily != AddressFamily.InterNetwork) return false;
        byte[] b = a.GetAddressBytes();
        return b[0] == 10 || (b[0] == 192 && b[1] == 168) || (b[0] == 172 && b[1] >= 16 && b[1] < 32);
    }

    static bool IsAllowedTarget(Uri uri) {
        if (uri == null || !uri.IsAbsoluteUri || uri.Scheme != "http" ||
            uri.Port <= 0 || uri.UserInfo.Length != 0 || uri.HostNameType != UriHostNameType.IPv4) return false;
        IPAddress ip;
        if (!IPAddress.TryParse(uri.Host, out ip) || !(IsPrivate(ip) || ip.Equals(IPAddress.Loopback))) return false;
        // Compare with the original authority before Uri normalizes numeric aliases.
        string raw = uri.OriginalString;
        if (!raw.StartsWith("http://", StringComparison.OrdinalIgnoreCase)) return false;
        string authority = raw.Substring(7).Split('/', '?', '#')[0];
        return authority == ip.ToString() || authority == ip.ToString() + ":" + uri.Port;
    }

    static async Task<string> ReadLimited(Stream input, CancellationToken token) {
        byte[] chunk = new byte[16384];
        using (var output = new MemoryStream()) {
            int n;
            while ((n = await input.ReadAsync(chunk, 0, chunk.Length, token).ConfigureAwait(false)) != 0) {
                if (output.Length + n > MaxResponseBytes) throw new InvalidDataException("响应体过大");
                output.Write(chunk, 0, n);
            }
            return Encoding.UTF8.GetString(output.GetBuffer(), 0, (int)output.Length);
        }
    }

    static string DetectLanGateway() {
        string bestIp = "192.168.77.1";
        int bestScore = 0;
        try {
            foreach (var n in NetworkInterface.GetAllNetworkInterfaces()) {
                if (n.OperationalStatus != OperationalStatus.Up) continue;
                bool usbOrEth = n.NetworkInterfaceType == NetworkInterfaceType.Ethernet
                             || n.Description.IndexOf("NCM", StringComparison.OrdinalIgnoreCase) >= 0
                             || n.Description.IndexOf("RNDIS", StringComparison.OrdinalIgnoreCase) >= 0;
                foreach (var gw in n.GetIPProperties().GatewayAddresses) {
                    var a = gw.Address;
                    if (!IsPrivate(a)) continue;
                    string ip = a.ToString();
                    int score = (ip == "192.168.77.1" ? 100 : 0)
                              + (ip.StartsWith("192.168.") ? 20 : 10)
                              + (usbOrEth ? 5 : 2);
                    if (score > bestScore) { bestScore = score; bestIp = ip; }
                }
            }
        } catch { }
        return bestIp;
    }

    static IPAddress PickLanIp() {
#if CHECK
        return IPAddress.Loopback;
#else
        IPAddress best = null;
        int score = 0;
        foreach (var n in NetworkInterface.GetAllNetworkInterfaces()) {
            if (n.OperationalStatus != OperationalStatus.Up) continue;
            var props = n.GetIPProperties();
            if (props.GatewayAddresses.Count == 0) continue;
            foreach (var it in props.UnicastAddresses) {
                var ip = it.Address;
                if (!IsPrivate(ip)) continue;
                int weight = (ip.ToString().StartsWith("192.168.77.") ? 8 : 0)
                           + (n.NetworkInterfaceType == NetworkInterfaceType.Wireless80211 ? 4 : 2);
                if (weight > score) { score = weight; best = ip; }
            }
        }
        if (best == null) throw new InvalidOperationException("No LAN IP");
        return best;
#endif
    }

    void CleanupLegacyProfiles() {
        try {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            foreach (var d in Directory.GetDirectories(baseDir, ".wv2-*")) {
                try { Directory.Delete(d, true); } catch { }
            }
        } catch { }
    }

    void LoadWindowBounds() {
        var bounds = Screen.PrimaryScreen.WorkingArea;
        int w = Math.Min(1280, Math.Max(760, bounds.Width - 64));
        int h = Math.Min(840, Math.Max(540, bounds.Height - 84));
        ClientSize = new Size(w, h);
        StartPosition = FormStartPosition.CenterScreen;
#if !CHECK
        try {
            if (!File.Exists(windowCfg)) return;
            string[] parts = File.ReadAllText(windowCfg, Encoding.UTF8).Trim().Split(',');
            if (parts.Length >= 2) {
                int sw = int.Parse(parts[0]), sh = int.Parse(parts[1]);
                if (sw >= 640 && sh >= 480) {
                    ClientSize = new Size(Math.Min(sw, bounds.Width - 20), Math.Min(sh, bounds.Height - 40));
                }
            }
            if (parts.Length >= 3 && parts[2] == "max") {
                WindowState = FormWindowState.Maximized;
            }
        } catch { }
#endif
    }

    void SaveWindowBounds() {
#if !CHECK
        try {
            Directory.CreateDirectory(appDataDir);
            Rectangle r = WindowState == FormWindowState.Normal ? new Rectangle(Location, ClientSize) : RestoreBounds;
            string state = WindowState == FormWindowState.Maximized ? "max" : "norm";
            File.WriteAllText(windowCfg, r.Width + "," + r.Height + "," + state, Encoding.UTF8);
        } catch { }
#endif
    }

    void StopShare() {
        shareTimer.Stop();
        var old = listener;
        listener = null;
        if (old != null) { try { old.Stop(); } catch { } }
    }

    string StartShare(IPAddress ip) {
        StopShare();
        string baseDir = AppDomain.CurrentDomain.BaseDirectory;
        string[] candidates = {
            Path.Combine(baseDir, "F50-Multilink.apk"),
            Path.GetFullPath(Path.Combine(baseDir, "..", "F50-Multilink.apk")),
            Path.Combine(baseDir, "F50-Link.apk"),
            Path.GetFullPath(Path.Combine(baseDir, "..", "F50-Link.apk"))
        };
        string apkPath = null;
        foreach (var c in candidates) { if (File.Exists(c)) { apkPath = c; break; } }

        string suffix = "";
        if (apkPath != null) {
            shareBytes = File.ReadAllBytes(apkPath);
            shareMime = "application/vnd.android.package-archive";
            shareFileName = Path.GetFileName(apkPath);
            suffix = "/" + shareFileName;
        } else {
            shareBytes = Encoding.UTF8.GetBytes(plainHtml);
            shareMime = "text/html; charset=utf-8";
            shareFileName = "";
            suffix = "";
        }

        var socket = new TcpListener(ip, 0);
        listener = socket;
        socket.Start(4);
        string route = "/" + Guid.NewGuid().ToString("N").Substring(0, 16) + suffix;
        string host = socket.LocalEndpoint.ToString();
        shareTimer.Start();

        Task.Run(async delegate {
            while (true) {
                try {
                    using (var client = await socket.AcceptTcpClientAsync()) {
                        IPAddress src = ((IPEndPoint)client.Client.RemoteEndPoint).Address;
                        if (!IsPrivate(src) && !IPAddress.IsLoopback(src)) continue;
                        client.ReceiveTimeout = 2000;
                        client.SendTimeout = 15000;
                        using (var stream = client.GetStream()) {
                            byte[] buf = new byte[4096];
                            int len = 0;
                            while (len < buf.Length) {
                                int n = stream.Read(buf, len, buf.Length - len);
                                if (n == 0) break;
                                len += n;
                                if (Encoding.ASCII.GetString(buf, 0, len).Contains("\r\n")) break;
                            }
                            bool ok = Encoding.ASCII.GetString(buf, 0, len).StartsWith("GET " + route + " HTTP/1.", StringComparison.Ordinal);
                            string disp = string.IsNullOrEmpty(shareFileName) ? "" : ("Content-Disposition: attachment; filename=\"" + shareFileName + "\"\r\n");
                            byte[] header = Encoding.ASCII.GetBytes(
                                (ok ? "HTTP/1.1 200 OK" : "HTTP/1.1 404 Not Found")
                                + "\r\nConnection: close\r\nContent-Type: " + shareMime
                                + "\r\n" + disp
                                + "Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Length: "
                                + (ok ? shareBytes.Length : 0) + "\r\n\r\n");
                            stream.Write(header, 0, header.Length);
                            if (ok && listener == socket) stream.Write(shareBytes, 0, shareBytes.Length);
                        }
                    }
                } catch (IOException) { continue; }
                  catch (ObjectDisposedException) { break; }
                  catch (SocketException) { break; }
                  catch (InvalidOperationException) { break; }
            }
        });
        return "http://" + host + route;
    }

    async void HandleHttpRequest(CoreWebView2 core, string payload) {
        string id = "";
        try {
            var reqObj = json.Deserialize<Dictionary<string, object>>(payload);
            id = reqObj.ContainsKey("id") ? Convert.ToString(reqObj["id"]) : "";
            string method = reqObj.ContainsKey("method") ? Convert.ToString(reqObj["method"]).ToUpperInvariant() : "GET";
            string urlStr = reqObj.ContainsKey("url") ? Convert.ToString(reqObj["url"]) : "";
            string body = reqObj.ContainsKey("body") ? Convert.ToString(reqObj["body"]) : "";
            int timeoutMs = reqObj.ContainsKey("timeout") ? Convert.ToInt32(reqObj["timeout"]) : 9000;

            Uri uri = new Uri(urlStr);
            if (!IsAllowedTarget(uri)) {
                SendHttpResponse(core, id, 0, "", "仅允许访问局域网设备地址");
                return;
            }

            using (var cts = new CancellationTokenSource(Math.Max(1500, Math.Min(30000, timeoutMs))))
            using (var msg = new HttpRequestMessage(method == "POST" ? HttpMethod.Post : HttpMethod.Get, uri)) {
                string contentType = "application/json";
                if (reqObj.ContainsKey("headers") && reqObj["headers"] is Dictionary<string, object>) {
                    foreach (var kv in (Dictionary<string, object>)reqObj["headers"]) {
                        if (string.Equals(kv.Key, "Content-Type", StringComparison.OrdinalIgnoreCase)) {
                            contentType = Convert.ToString(kv.Value);
                        } else {
                            msg.Headers.TryAddWithoutValidation(kv.Key, Convert.ToString(kv.Value));
                        }
                    }
                }
                if (method == "POST") {
                    msg.Content = new StringContent(body ?? "", Encoding.UTF8, contentType.Split(';')[0].Trim());
                }
                using (var resp = await http.SendAsync(msg, HttpCompletionOption.ResponseHeadersRead, cts.Token).ConfigureAwait(false)) {
                    if (resp.Content.Headers.ContentLength > MaxResponseBytes)
                        throw new InvalidDataException("响应体过大");
                    using (cts.Token.Register(() => resp.Dispose()))
                    using (var input = await resp.Content.ReadAsStreamAsync().ConfigureAwait(false)) {
                        string respBody = await ReadLimited(input, cts.Token).ConfigureAwait(false);
                        SendHttpResponse(core, id, (int)resp.StatusCode, respBody, "");
                    }
                }
            }
        } catch (TaskCanceledException) {
            SendHttpResponse(core, id, 0, "", "连接超时");
        } catch (Exception ex) {
            string msg = ex.InnerException != null ? ex.InnerException.Message : ex.Message;
            SendHttpResponse(core, id, 0, "", msg);
        }
    }

    void SendHttpResponse(CoreWebView2 core, string id, int status, string body, string error) {
        if (IsDisposed || Disposing) return;
        string serialized = "httpRes:" + json.Serialize(new Dictionary<string, object> {
            { "id", id },
            { "status", status },
            { "body", body ?? "" },
            { "error", error ?? "" }
        });
        try {
            if (InvokeRequired) BeginInvoke(new Action(() => { if (!IsDisposed && !Disposing) core.PostWebMessageAsString(serialized); }));
            else core.PostWebMessageAsString(serialized);
        } catch { }
    }

    void OnNetworkChanged(object sender, EventArgs e) {
        if (IsDisposed || Disposing) return;
        try {
            BeginInvoke(new Action(() => {
                if (IsDisposed || Disposing) return;
                netDebounce.Stop();
                netDebounce.Start();
            }));
        } catch { }
    }

    public F50() {
#if CHECK
        profile = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".wv2-check-" + Guid.NewGuid().ToString("N"));
#else
        profile = Path.Combine(appDataDir, "WebView2");
#endif
        windowCfg = Path.Combine(appDataDir, "window.cfg");
        Text = "F50 Multilink  ·  3.2.0";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        AutoScaleMode = AutoScaleMode.Dpi;
        MinimumSize = new Size(640, 480);
        LoadWindowBounds();

        Controls.Add(view);
        view.Dock = DockStyle.Fill;
        shareTimer.Tick += (s, e) => StopShare();
        netDebounce.Tick += async (s, e) => {
            netDebounce.Stop();
            if (IsDisposed || Disposing || view.CoreWebView2 == null) return;
            string gw = await Task.Run(() => DetectLanGateway());
            if (!IsDisposed && !Disposing && view.CoreWebView2 != null) {
                view.CoreWebView2.PostWebMessageAsString("netChanged:" + gw);
            }
        };
        Resize += (s, e) => {
            if (view.CoreWebView2 != null) {
                view.CoreWebView2.PostWebMessageAsString(WindowState == FormWindowState.Minimized ? "power:pause" : "power:resume");
            }
        };
        FormClosing += (s, e) => SaveWindowBounds();
        FormClosed += (s, e) => {
            NetworkChange.NetworkAddressChanged -= OnNetworkChanged;
            StopShare();
            shareTimer.Dispose();
            netDebounce.Dispose();
            view.Dispose();
        };
    }

    protected override async void OnShown(EventArgs ev) {
        base.OnShown(ev);
        var _cleanup = Task.Run(() => CleanupLegacyProfiles());
        try {
            plainHtml = Resource("mobile");
            Directory.CreateDirectory(profile);
            var env = await CoreWebView2Environment.CreateAsync(null, profile);
            await view.EnsureCoreWebView2Async(env);
            var core = view.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.NewWindowRequested += (s, e) => e.Handled = true;
            core.NavigationStarting += (s, e) => {
                StopShare();
                if (e.Uri != "about:blank" && !e.Uri.StartsWith("data:text/html")) e.Cancel = true;
            };
            core.WebMessageReceived += async (s, e) => {
                string action = e.TryGetWebMessageAsString();
                if (string.IsNullOrEmpty(action)) return;
                if (action.StartsWith("http:")) {
                    HandleHttpRequest(core, action.Substring(5));
                } else if (action == "detect") {
                    string gw = await Task.Run(() => DetectLanGateway());
                    if (!IsDisposed && !Disposing) core.PostWebMessageAsString("gateway:" + gw);
                } else if (action == "stop") {
                    StopShare();
                } else if (action.StartsWith("vault:", StringComparison.Ordinal)) {
                    IPAddress address;
                    if (IPAddress.TryParse(action.Substring(6), out address) && IsPrivate(address)) {
                        try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("https://" + address + ":8787/") { UseShellExecute = true }); }
                        catch { MessageBox.Show("请复制随身空间地址到浏览器打开。", "F50 Multilink"); }
                    }
                } else if (action == "share") {
                    try { core.PostWebMessageAsString("share:" + StartShare(PickLanIp())); }
                    catch { StopShare(); core.PostWebMessageAsString("share:error"); }
                }
            };
            NetworkChange.NetworkAddressChanged += OnNetworkChanged;
#if CHECK
            core.NavigationCompleted += async (s, e) => { await Verify(core); };
            string injected = plainHtml.Replace("</body>", "<script>window.__f50SkipAutoLogin=true;</script><script>" + Resource("qr") + "\n" + Resource("windows") + "</script></body>");
#else
            string injected = plainHtml.Replace("</body>", "<script>" + Resource("qr") + "\n" + Resource("windows") + "</script></body>");
#endif
            core.NavigateToString(injected);
        } catch (Exception e) {
#if CHECK
            File.WriteAllText("check.txt", e.ToString());
#else
            MessageBox.Show("无法初始化 WebView2，请确认系统已安装 Microsoft Edge WebView2 Runtime。\n" + e.Message, "F50 Multilink");
#endif
            Close();
        }
    }

#if CHECK
    async Task Verify(CoreWebView2 core) {
        try {
            foreach (var host in new[] { "10.0.0.1", "172.31.255.254:8080", "192.168.1.1:80", "127.0.0.1" })
                if (!IsAllowedTarget(new Uri("http://" + host + "/ubus"))) throw new Exception("LAN address rejected");
            foreach (var host in new[] { "localhost", "test.lan", "test.local", "127.0.0.2", "127.1", "172.32.0.1", "u@10.0.0.1" })
                if (IsAllowedTarget(new Uri("http://" + host + "/ubus"))) throw new Exception("Unexpected target accepted");
            using (var input = new MemoryStream(new byte[MaxResponseBytes + 1])) {
                try {
                    await ReadLimited(input, CancellationToken.None);
                    throw new Exception("Oversized response accepted");
                } catch (InvalidDataException) { }
            }
            await Task.Delay(700);
            string h1 = await core.ExecuteScriptAsync("document.querySelector('h1').textContent");
            string shareBtn = await core.ExecuteScriptAsync("document.querySelector('#share').textContent");
            await core.ExecuteScriptAsync("document.querySelector('#share').click()");
            await Task.Delay(450);
            string url = (await core.ExecuteScriptAsync("document.querySelector('#address').textContent")).Trim('"');
            if (!url.StartsWith("http://127.0.0.1:")) throw new Exception("expected loopback url: " + url);
            using (var c = new WebClient()) {
                c.Proxy = null;
                byte[] dl = c.DownloadData(url);
                if (dl.Length != shareBytes.Length) throw new Exception("share download length mismatch");
                try {
                    c.DownloadData(url + "x");
                    throw new Exception("invalid path should 404");
                } catch (WebException ex) {
                    if (((HttpWebResponse)ex.Response).StatusCode != HttpStatusCode.NotFound) throw;
                }
            }
            string hasQr = await core.ExecuteScriptAsync("!!document.querySelector('#inside svg')");
            await core.ExecuteScriptAsync("document.querySelector('dialog').close()");
            await Task.Delay(200);
            if (listener != null) throw new Exception("listener not closed after modal close");
            File.WriteAllText("check.txt", "OK " + h1 + " " + shareBtn + " qr=" + hasQr + " url=" + url);
        } catch (Exception e) {
            File.WriteAllText("check.txt", "FAIL " + e.ToString());
        }
        Close();
    }
#endif

    [DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();

    [DllImport("user32.dll")]
    static extern bool SetProcessDpiAwarenessContext(IntPtr dpiFlag);

    static void EnableBestDpi() {
        try {
            // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
            if (SetProcessDpiAwarenessContext(new IntPtr(-4))) return;
        } catch { }
        try { SetProcessDPIAware(); } catch { }
    }

    [STAThread]
    static void Main() {
        EnableBestDpi();
        Application.EnableVisualStyles();
        var app = new F50();
        Application.Run(app);
#if CHECK
        for (int i = 0; i < 20 && Directory.Exists(app.profile); i++) {
            try { Directory.Delete(app.profile, true); }
            catch (IOException) { Thread.Sleep(150); }
            catch (UnauthorizedAccessException) { Thread.Sleep(150); }
        }
#endif
    }
}
