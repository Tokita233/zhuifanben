using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Text.Json;
using System.Diagnostics;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Shell;
using System.Collections.Generic;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Forms=System.Windows.Forms;
using Drawing=System.Drawing;

class Host : Application {
    const string RunKey=@"Software\Microsoft\Windows\CurrentVersion\Run";
    const string Login="ZhuifanbenLite";
    static string LoginCommand=>$"\"{Environment.ProcessPath}\" --silent";
    static string Root=AppContext.BaseDirectory;
    static string Assets=Path.Combine(Root,"app");
    static string Data=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"ZhuifanbenLite");
    [StructLayout(LayoutKind.Sequential)]
    struct POINT { public int X, Y; }
    const uint MONITOR_DEFAULTTONEAREST = 2;
    const int MDT_EFFECTIVE_DPI = 0;
    const long MaxLogBytes = 262144;
    const int KeepLogBytes = 32768;

    [DllImport("user32.dll")]
    static extern IntPtr MonitorFromPoint(POINT pt, uint dwFlags);
    [DllImport("shcore.dll")]
    static extern int GetDpiForMonitor(IntPtr hmonitor, int dpiType, out uint dpiX, out uint dpiY);
    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int val, int size);

    static readonly System.Windows.Media.SolidColorBrush DarkBgBrush = CreateFrozenBrush(0x10, 0x1a, 0x1b);
    static readonly System.Windows.Media.SolidColorBrush LightBgBrush = CreateFrozenBrush(0xf0, 0xf8, 0xf5);
    static System.Windows.Media.SolidColorBrush CreateFrozenBrush(byte r, byte g, byte b) {
        var brush = new System.Windows.Media.SolidColorBrush(System.Windows.Media.Color.FromRgb(r, g, b));
        brush.Freeze();
        return brush;
    }
    static System.Windows.Media.SolidColorBrush ThemeBrush(bool dark) => dark ? DarkBgBrush : LightBgBrush;
    static Drawing.Color ThemeWebViewColor(bool dark) => dark ? Drawing.Color.FromArgb(0x10, 0x1a, 0x1b) : Drawing.Color.FromArgb(0xf0, 0xf8, 0xf5);
    static bool ReadSystemDarkTheme() {
        try {
            using var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
            if (key?.GetValue("AppsUseLightTheme") is int v) return v == 0;
        } catch { }
        return false;
    }
    static void ApplyWindowTheme(Window w, bool dark) {
        if (w == null) return;
        if (!w.AllowsTransparency) {
            w.Background = ThemeBrush(dark);
            if (w.Content is IWebView2 view) {
                try { view.DefaultBackgroundColor = ThemeWebViewColor(dark); } catch { }
            }
        }
        var hwnd = new WindowInteropHelper(w).Handle;
        if (hwnd == IntPtr.Zero) return;
        int val = dark ? 1 : 0;
        if (DwmSetWindowAttribute(hwnd, 20, ref val, sizeof(int)) != 0)
            DwmSetWindowAttribute(hwnd, 19, ref val, sizeof(int));
    }

    readonly Forms.NotifyIcon tray=new();
    readonly Process worker=new();
    readonly Channel<string> sendQueue=Channel.CreateUnbounded<string>(new UnboundedChannelOptions{SingleReader=true});
    readonly Channel<string> recvQueue=Channel.CreateUnbounded<string>(new UnboundedChannelOptions{SingleWriter=true,SingleReader=true});
    Task writerTask;
    readonly Dictionary<string,Window> windows=new();
    readonly Dictionary<string,CoreWebView2> pages=new();
    readonly UTF8Encoding utf=new(false);
    readonly object logLock=new();
    CoreWebView2Environment browser;
    bool closing,testing,isDarkTheme=ReadSystemDarkTheme();
    string menuJson;
    readonly Queue<(int Id,string Title,string Body)> notices=new();
    int? balloon;
    readonly System.Windows.Threading.DispatcherTimer noticeTimer=new(){Interval=TimeSpan.FromSeconds(30)};
    void NextNotice(){
        if(closing||balloon!=null||!notices.TryDequeue(out var n))return;
        balloon=n.Id;
        tray.ShowBalloonTip(6000,n.Title,n.Body,Forms.ToolTipIcon.Info);
        noticeTimer.Start();
    }
    void FinishNotice(){
        noticeTimer.Stop();
        balloon=null;
        NextNotice();
    }
    string bridge;
    [STAThread]
    static void Main(string[] args){
        bool test=args.Contains("--verify");
        if(test) Data=Path.Combine(Path.GetTempPath(),"ZFB-test-"+Guid.NewGuid().ToString("N"));
        string key="Local\\ZhuifanbenLite"+(test?Guid.NewGuid().ToString("N"):"");
        using var mutex=new Mutex(true,key,out var first);
        using var activate=new EventWaitHandle(false,EventResetMode.AutoReset,key+"Activate");
        using var quit=new EventWaitHandle(false,EventResetMode.AutoReset,key+"Quit");
        if(!first){(args.Contains("--quit")?quit:activate).Set();return;}
        if(args.Contains("--quit"))return;
        Directory.CreateDirectory(Data);
        var host=new Host{ShutdownMode=ShutdownMode.OnExplicitShutdown,testing=test};
        host.Startup+=async (_,_)=>{
            try{
                await host.Start(args);
                _ = Task.Run(()=>{while(true){var id=WaitHandle.WaitAny(new[]{activate,quit});host.Dispatcher.InvokeAsync(()=>host.Send(new{type="activate",args=id==1?new[]{"--quit"}:Array.Empty<string>()}));}});
            }catch(Exception ex){host.Fail(ex);}
        };
        host.SessionEnding+=(_,_)=>host.Send(new{type="exit"});
        host.Run();
    }
    void Log(string line){
        try{
            lock(logLock){
                Directory.CreateDirectory(Data);
                var path=Path.Combine(Data,"host.log");
                var entry=DateTime.Now+" "+line+Environment.NewLine;
                var info=new FileInfo(path);
                if(info.Exists&&info.Length>MaxLogBytes){
                    byte[] tail;
                    using(var fs=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite)){
                        int take=(int)Math.Min(KeepLogBytes,fs.Length);
                        fs.Seek(-take,SeekOrigin.End);
                        tail=new byte[take];
                        int read=0;
                        while(read<take){
                            int n=fs.Read(tail,read,take-read);
                            if(n<=0)break;
                            read+=n;
                        }
                        if(read<take)Array.Resize(ref tail,read);
                    }
                    int nl=Array.IndexOf(tail,(byte)'\n');
                    string kept=nl>=0&&nl+1<tail.Length?utf.GetString(tail,nl+1,tail.Length-nl-1):"";
                    string header=DateTime.Now+" [log rotated]"+Environment.NewLine;
                    File.WriteAllText(path,header+kept+entry,utf);
                    return;
                }
                File.AppendAllText(path,entry,utf);
            }
        }catch{ /* Logging must never crash the app. */ }
    }
    void Fail(Exception ex){
        Log(ex.ToString());
        if(!testing)MessageBox.Show(ex.Message,"追番本");
        Stop(1);
    }
    void Stop(int code=0){
        if(closing)return;
        closing=true;
        sendQueue.Writer.TryComplete();
        SystemEvents.DisplaySettingsChanged-=DisplaysChanged;
        noticeTimer.Stop();
        try{tray.Visible=false;tray.Dispose();}catch{}
        if(started){
            try{writerTask?.Wait(300);}catch{}
            try{
                if(!worker.HasExited){
                    try{worker.StandardInput.Close();}catch{}
                    if(!worker.WaitForExit(1500)){
                        try{worker.Kill(true);}catch{}
                        try{worker.WaitForExit(1000);}catch{}
                    }
                }
            }catch{}
        }
        Shutdown(code);
    }
    static (double X,double Y) ScreenScale(Forms.Screen s){
        try{
            var b=s.Bounds;
            var hmon=MonitorFromPoint(new POINT{X=b.Left+b.Width/2,Y=b.Top+b.Height/2},MONITOR_DEFAULTTONEAREST);
            if(hmon!=IntPtr.Zero&&GetDpiForMonitor(hmon,MDT_EFFECTIVE_DPI,out uint dx,out uint dy)==0&&dx>0&&dy>0)
                return (dx/96.0,dy/96.0);
        }catch{}
        var primary=Forms.Screen.PrimaryScreen;
        var fallback=primary!=null&&SystemParameters.PrimaryScreenWidth>0
            ?primary.Bounds.Width/SystemParameters.PrimaryScreenWidth
            :1.0;
        if(!double.IsFinite(fallback)||fallback<=0)fallback=1.0;
        return (fallback,fallback);
    }
    object Displays()=>Forms.Screen.AllScreens.OrderByDescending(s=>s.Primary).Select(s=>{
        var r=s.WorkingArea;
        var (scaleX,scaleY)=ScreenScale(s);
        return new{workArea=new{x=r.X/scaleX,y=r.Y/scaleY,width=r.Width/scaleX,height=r.Height/scaleY}};
    }).ToArray();
    void DisplaysChanged(object sender,EventArgs e)=>Dispatcher.InvokeAsync(()=>Send(new{type="screens",displays=Displays()}));
    void Send(object data){
        if(closing||!started||worker.HasExited)return;
        sendQueue.Writer.TryWrite(JsonSerializer.Serialize(data));
    }
    static string Node(){
        var cfg=Path.Combine(Root,"node.path");
        string configured=File.Exists(cfg)?File.ReadAllText(cfg).Trim():"";
        var options=new[]{
            Environment.GetEnvironmentVariable("ZFB_NODE"),
            Path.Combine(Root,"runtime","node.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"nodejs","node.exe"),
            configured
        };
        var selected=options.FirstOrDefault(x=>!string.IsNullOrWhiteSpace(x)&&Path.IsPathFullyQualified(x)&&File.Exists(x));
        if(selected!=null)return selected;
        throw new FileNotFoundException("需要内置 runtime\\node.exe 或 Node.js 22/24。请重新安装追番本，或设置 ZFB_NODE 为 node.exe 的完整路径。");
    }
    bool started;
    async Task Start(string[] args){
        var options=new CoreWebView2EnvironmentOptions();
        var browserArgs=new List<string>();
        if(args.Contains("--no-gpu")||args.Contains("--disable-gpu")||Environment.GetEnvironmentVariable("TODO_NO_GPU")=="1")
            browserArgs.Add("--disable-gpu");
        var proxy=Environment.GetEnvironmentVariable("HTTPS_PROXY");
        if(string.IsNullOrWhiteSpace(proxy))proxy=Environment.GetEnvironmentVariable("HTTP_PROXY");
        if(Uri.TryCreate(proxy,UriKind.Absolute,out var u)&&(u.Scheme=="http"||u.Scheme=="https")&&u.Host.Length>0)
            browserArgs.Add("--proxy-server="+u.Scheme+"://"+u.Authority);
        if(browserArgs.Count>0)
            options.AdditionalBrowserArguments=string.Join(" ",browserArgs);
        browser=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Data,"WebView2"),options);
        var pre=File.ReadAllText(Path.Combine(Assets,"electron","preload.js"));
        bridge="(()=>{if(window!==top||location.protocol!=='file:')return;\n"+File.ReadAllText(Path.Combine(Assets,"electron","webview.js"))+"\n"+pre.Substring(pre.IndexOf('\n'))+"\n})();";
        var p=worker.StartInfo;
        p.FileName=Node();p.WorkingDirectory=Assets;
        p.UseShellExecute=false;p.CreateNoWindow=true;
        p.RedirectStandardInput=p.RedirectStandardOutput=p.RedirectStandardError=true;
        p.StandardInputEncoding=p.StandardOutputEncoding=p.StandardErrorEncoding=utf;
        if(testing){p.ArgumentList.Add("--require");p.ArgumentList.Add(Path.Combine(Root,"verify.cjs"));}
        p.ArgumentList.Add(Path.Combine(Assets,"electron","main.js"));
        if(args.Contains("--silent"))p.ArgumentList.Add("--silent");
        p.Environment.Remove("TODO_SELFTEST");
        p.Environment["ZFB_LITE_DATA"]=Data;
        p.Environment["ZFB_SCREENS"]=JsonSerializer.Serialize(Displays());
        p.Environment["ZFB_WEBVIEW"]=browser.BrowserVersionString;
        p.Environment["ZFB_LOGIN"]="0";
        if(!testing)try{
            using var run=Registry.CurrentUser.OpenSubKey(RunKey);
            if(string.Equals(run?.GetValue(Login) as string,LoginCommand,StringComparison.OrdinalIgnoreCase))p.Environment["ZFB_LOGIN"]="1";
        }catch(Exception e){Log(e.Message);}
        worker.Start();started=true;
        writerTask=Task.Run(WriteLoop);
        _=Task.Run(PumpStdout);
        worker.ErrorDataReceived+=(_,e)=>{if(e.Data!=null)Dispatcher.InvokeAsync(()=>Log(e.Data));};
        worker.BeginErrorReadLine();
        tray.Icon=new Drawing.Icon(Path.Combine(Assets,"electron","assets","icon.ico"));
        tray.MouseClick+=(_,e)=>{if(e.Button==Forms.MouseButtons.Left)Send(new{type="tray"});};
        tray.BalloonTipClicked+=(_,_)=>{if(balloon is int id)Send(new{type="notice",id});};
        tray.BalloonTipClosed+=(_,_)=>FinishNotice();
        noticeTimer.Tick+=(_,_)=>FinishNotice();
        tray.Visible=!testing;
        SystemEvents.DisplaySettingsChanged+=DisplaysChanged;
        _=Read();
    }
    async Task WriteLoop(){
        try{
            await foreach(var line in sendQueue.Reader.ReadAllAsync().ConfigureAwait(false)){
                if(closing||worker.HasExited)break;
                await worker.StandardInput.WriteLineAsync(line).ConfigureAwait(false);
            }
        }catch(IOException err){
            if(!closing)await Dispatcher.InvokeAsync(()=>Fail(err));
        }catch(ObjectDisposedException){}
    }
    async Task PumpStdout(){
        try{
            while(!closing&&await worker.StandardOutput.ReadLineAsync().ConfigureAwait(false) is string line){
                recvQueue.Writer.TryWrite(line);
            }
        }catch(Exception err){
            if(!closing){recvQueue.Writer.TryComplete(err);return;}
        }
        recvQueue.Writer.TryComplete();
    }
    async Task Read(){
        try{
            await foreach(var line in recvQueue.Reader.ReadAllAsync()){
                if(closing)break;
                if(!line.StartsWith("{")){Log(line);continue;}
                using var doc=JsonDocument.Parse(line);
                await Handle(doc.RootElement);
            }
            if(!closing)Fail(new Exception("后台进程已退出。请查看 "+Data+@"\host.log"));
        }catch(Exception e){if(!closing)Fail(e);}
    }
    static string S(JsonElement m,string key)=>m.TryGetProperty(key,out var x)?x.GetString():"";
    static bool B(JsonElement m,string key)=>m.TryGetProperty(key,out var x)&&x.ValueKind==JsonValueKind.True;
    static void Bounds(Window w, JsonElement b){
        if(b.TryGetProperty("x",out var x)){w.Left=x.GetDouble();w.Top=b.GetProperty("y").GetDouble();}
        w.Width=b.GetProperty("width").GetDouble();w.Height=b.GetProperty("height").GetDouble();
    }
    static string FirstNonEmpty(params string[] values)=>values.FirstOrDefault(v=>!string.IsNullOrWhiteSpace(v))??"";
    static string ResolveInitialDir(string init){
        if(string.IsNullOrWhiteSpace(init))return null;
        try{
            string trimmed=init.Trim().Trim('"');
            if(Directory.Exists(trimmed))return trimmed;
            string parent=Path.GetDirectoryName(trimmed);
            if(!string.IsNullOrEmpty(parent)&&Directory.Exists(parent))return parent;
        }catch{}
        return null;
    }
    void Menu(JsonElement items){
        menuJson=items.GetRawText();
        var menu=new TrayMenu(isDarkTheme);
        int i=0;
        foreach(var m in items.EnumerateArray()){
            int index=i++;
            if(S(m,"type")=="separator"){menu.Items.Add(new Forms.ToolStripSeparator());continue;}
            var item=new Forms.ToolStripMenuItem(S(m,"label")){Checked=B(m,"checked"),CheckOnClick=S(m,"type")=="checkbox"};
            item.Click+=(_,_)=>Send(new{type="menu",index,@checked=item.Checked});
            menu.Items.Add(item);
        }
        menu.Fit();
        var old=tray.ContextMenuStrip;tray.ContextMenuStrip=menu;old?.Dispose();
    }
    async Task Handle(JsonElement m){
        string type=S(m,"type"),id=S(m,"win");
        windows.TryGetValue(id,out var w);
        switch(type){
        case "create":await Create(id,m.GetProperty("bounds"));break;
        case "event":case "reply":if(pages.TryGetValue(id,out var page))page.PostWebMessageAsJson(m.GetRawText());break;
        case "bounds":if(w!=null)Bounds(w,m.GetProperty("bounds"));break;
        case "restore":if(w!=null)w.WindowState=WindowState.Normal;break;
        case "maximize":if(w!=null)w.WindowState=WindowState.Maximized;break;
        case "show":w?.Show();break;
        case "hide":w?.Hide();break;
        case "top":if(w!=null)w.Topmost=B(m,"on");break;
        case "focus":if(!testing)w?.Activate();break;
        case "tip":tray.Text=S(m,"text");break;
        case "menu":Menu(m.GetProperty("menu"));break;
        case "theme":{
            bool dark=m.TryGetProperty("dark",out _)?B(m,"dark"):S(m,"theme")=="dark";
            bool changed=dark!=isDarkTheme;
            isDarkTheme=dark;
            if(windows.TryGetValue("main",out var mainWin))ApplyWindowTheme(mainWin,isDarkTheme);
            if(changed&&menuJson!=null){
                using var menuDoc=JsonDocument.Parse(menuJson);
                Menu(menuDoc.RootElement);
            }
            break;
        }
        case "pickFolder":case "pickFile":{
            int? token=m.TryGetProperty("token",out var tok)?tok.GetInt32():null;
            if(testing){
                if(token is int t)Send(new{type="result",token=t,value="",error=""});
                break;
            }
            bool isFolder=type=="pickFolder";
            string title=S(m,"title");
            string filter=S(m,"filter");
            string init=FirstNonEmpty(S(m,"defaultPath"),S(m,"initialDir"),S(m,"initialDirectory"),S(m,"dir"),S(m,"file"),S(m,"path"));
            _=Dispatcher.InvokeAsync(()=>{
                string value="",error="";
                try{
                    windows.TryGetValue("main",out var owner);
                    Window dialogOwner=owner!=null&&owner.IsVisible?owner:null;
                    string dir=ResolveInitialDir(init);
                    if(isFolder){
                        var dlg=new OpenFolderDialog{
                            Title=string.IsNullOrWhiteSpace(title)?"选择文件夹":title
                        };
                        if(dir!=null)dlg.InitialDirectory=dir;
                        bool? ok=dialogOwner!=null?dlg.ShowDialog(dialogOwner):dlg.ShowDialog();
                        if(ok==true)value=dlg.FolderName??"";
                    }else{
                        var dlg=new OpenFileDialog{
                            Title=string.IsNullOrWhiteSpace(title)?"选择文件":title,
                            Filter=string.IsNullOrWhiteSpace(filter)?"可执行文件 (*.exe)|*.exe|所有文件 (*.*)|*.*":filter,
                            CheckFileExists=true
                        };
                        if(dir!=null)dlg.InitialDirectory=dir;
                        if(!string.IsNullOrWhiteSpace(init)){
                            string trimmed=init.Trim().Trim('"');
                            if(File.Exists(trimmed))dlg.FileName=Path.GetFileName(trimmed);
                        }
                        bool? ok=dialogOwner!=null?dlg.ShowDialog(dialogOwner):dlg.ShowDialog();
                        if(ok==true)value=dlg.FileName??"";
                    }
                }catch(Exception e){
                    error=e.Message;
                    Log(error);
                }
                if(token is int t)Send(new{type="result",token=t,value,error});
            });
            break;
        }
        case "notice":
            if(!testing){notices.Enqueue((m.GetProperty("id").GetInt32(),S(m,"title"),S(m,"body")));NextNotice();}break;
        case "login":case "url":case "folder":case "reveal":{
            string error="";
            try{
                if(!testing){
                    if(type=="login"){
                        using var run=Registry.CurrentUser.CreateSubKey(RunKey);
                        if(B(m,"login"))run.SetValue(Login,LoginCommand);
                        else run.DeleteValue(Login,false);
                        if(!Equals(run.GetValue(Login),B(m,"login")?LoginCommand:null))throw new IOException("未能保存开机自启设置。");
                    }else if(type=="reveal")Process.Start("explorer.exe","/select,\""+S(m,"file")+"\"");
                    else Process.Start(new ProcessStartInfo(type=="url"?S(m,"url"):S(m,"file")){UseShellExecute=true});
                }
            }catch(Exception e){error=e.Message;Log(error);}
            if(m.TryGetProperty("token",out var token))Send(new{type="result",token=token.GetInt32(),error});
            else if(error!="")MessageBox.Show(error,"追番本");
            break;
        }
        case "error":if(testing)throw new Exception(S(m,"body"));MessageBox.Show(S(m,"body"),S(m,"title"));break;
        case "quit":Stop();break;
        }
    }
    async Task Create(string id,JsonElement bounds){
        bool widget=id=="widget";
        var w=new Window{Title=widget?"追番本 · 桌面小组件":"追番本",MinWidth=widget?250:940,MinHeight=widget?240:620,ShowActivated=false,ShowInTaskbar=false,Opacity=0};
        windows[id]=w;
        Bounds(w,bounds);
        if(!bounds.TryGetProperty("x",out _))w.WindowStartupLocation=WindowStartupLocation.CenterScreen;
        if(widget){
            w.WindowStyle=WindowStyle.None;w.AllowsTransparency=true;
            w.Background=System.Windows.Media.Brushes.Transparent;
            WindowChrome.SetWindowChrome(w,new WindowChrome{CaptionHeight=0,ResizeBorderThickness=new Thickness(6),GlassFrameThickness=new Thickness(0)});
        }else{
            w.Background=ThemeBrush(isDarkTheme);
            w.SourceInitialized+=(_,_)=>ApplyWindowTheme(w,isDarkTheme);
        }
        // Only the transparent widget needs WPF composition. The main view owns the entire client area.
        IWebView2 view=widget?new WebView2CompositionControl():new WebView2();
        view.DefaultBackgroundColor=widget?Drawing.Color.Transparent:ThemeWebViewColor(isDarkTheme);
        w.Content=view;
        if(testing){w.Left=-4000;w.Top=-4000;w.WindowStartupLocation=WindowStartupLocation.Manual;}
        w.Closing+=(_,e)=>{if(!closing){e.Cancel=true;Send(new{type="close",win=id});}};
        w.Closed+=(_,_)=>((IDisposable)view).Dispose();
        w.Activated+=(_,_)=>Send(new{type="focus",win=id});
        void Persist(object sender,EventArgs e){
            if(testing||w.Opacity==0||!w.IsVisible||!double.IsFinite(w.Left)||!double.IsFinite(w.Top))return;
            Send(new{type="bounds",win=id,bounds=new{x=w.Left,y=w.Top,width=w.ActualWidth,height=w.ActualHeight},
                min=w.WindowState==WindowState.Minimized,max=w.WindowState==WindowState.Maximized});
        }
        w.LocationChanged+=Persist;w.SizeChanged+=Persist;w.StateChanged+=Persist;
        // Composition needs a loaded visual tree, even during silent startup.
        w.Show();
        await view.EnsureCoreWebView2Async(browser);
        w.Hide();w.Opacity=1;w.ShowActivated=w.ShowInTaskbar=!widget&&!testing;
        var page=view.CoreWebView2;pages[id]=page;
        var uri=new Uri(Path.Combine(Assets,widget?"widget.html":"index.html")).AbsoluteUri;
        page.Settings.AreDefaultContextMenusEnabled=false;
        page.Settings.IsStatusBarEnabled=false;
        page.Settings.IsZoomControlEnabled=false;
        page.Settings.AreDevToolsEnabled=false;
        page.NavigationStarting+=(_,e)=>e.Cancel=e.Uri!=uri;
        int recoveries=0;
        page.ProcessFailed+=(_,e)=>{
            if(closing)return;
            Log(id+" WebView2 "+e.ProcessFailedKind);
            if(e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited){
                if(++recoveries<=2)page.Reload();
                else Fail(new Exception("页面连续异常退出，请重新打开追番本。"));
            }else if(e.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited){
                Fail(new Exception("WebView2 已退出，请重新打开追番本。"));
            }
        };
        page.NewWindowRequested+=(_,e)=>e.Handled=true;
        page.WebMessageReceived+=(_,e)=>{
            if(e.Source!=uri||page.Source!=uri)return;
            using var doc=JsonDocument.Parse(e.WebMessageAsJson);
            var message=doc.RootElement;
            if(S(message,"channel")=="drag"){
                if(widget&&Mouse.LeftButton==MouseButtonState.Pressed){
                    try{w.DragMove();}catch(InvalidOperationException){/* Mouse released before dispatch. */}
                }
                return;
            }
            Send(new{type="call",win=id,message});
        };
        await page.AddScriptToExecuteOnDocumentCreatedAsync(bridge);
        page.NavigationCompleted+=async (_,e)=>{
            if(!e.IsSuccess&&e.WebErrorStatus==CoreWebView2WebErrorStatus.OperationCanceled)return;
            if(!e.IsSuccess){Fail(new Exception(e.WebErrorStatus.ToString()));return;}
            Send(new{type="ready",win=id});
            if(testing&&!widget)try{await Verify(page);}catch(Exception ex){Fail(ex);}
        };
        page.Navigate(uri);
    }
    async Task Verify(CoreWebView2 p){
        var result=Path.Combine(Root,"verify");
        Directory.CreateDirectory(result);
        File.Delete(Path.Combine(result,"ok.txt"));
        async Task Check(string name,string expr){
            var text=await p.ExecuteScriptAsync(expr);
            Log(name+" "+text);
            if(text!="true")throw new Exception(name+" failed: "+text);
        }
        async Task Shot(string name,CoreWebView2 page){
            await Task.Delay(450);
            using var stream=File.Create(Path.Combine(result,name+".png"));
            await page.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
        }
        await Task.Delay(1600);
        if(Environment.GetCommandLineArgs().Contains("--silent")){
            if(windows["main"].IsVisible)throw new Exception("Silent startup opened main window");
            Send(new{type="tray"});
            await Task.Delay(500);
        }
        if(!windows["main"].IsVisible)throw new Exception("Main window not shown");
        Log("main window visible");
        await Check("boot","!!window.desktop && !!document.querySelector('#btnMenu') && !!window.__airApi");
        await p.ExecuteScriptAsync("(async()=>{const a=await desktop.library(true);const b=await desktop.library(false,a.revisions);window.deltaOK=!!a.files&&!('files' in b)&&!('feeds' in b)&&b.downloads[0].percent===68})()");
        await Task.Delay(500);
        await Check("delta","window.deltaOK===true");
        await Shot("home",p);
        await p.ExecuteScriptAsync("(()=>{const main=document.querySelector('.main'),list=main.querySelector('.lib'),card=list.querySelector('.lib-card');for(let i=0;i<100;i++){let copy=card.cloneNode(true);copy.dataset.scrollTest='';list.append(copy)}main.scrollTop=main.scrollHeight;window.scrollOK=main.scrollTop>0})()");
        await Task.Delay(200);
        await Check("scroll","window.scrollOK&&document.querySelector('.main').scrollTop>0");
        await p.ExecuteScriptAsync("document.querySelectorAll('[data-scroll-test]').forEach(e=>e.remove());document.querySelector('.main').scrollTop=0");

        var menu=tray.ContextMenuStrip;
        menu.PerformLayout();
        if(menu.Items.Count!=9)throw new Exception("Unexpected tray menu count: "+menu.Items.Count);
        using(var bitmap=new Drawing.Bitmap(menu.Width,menu.Height)){
            menu.DrawToBitmap(bitmap,new Drawing.Rectangle(0,0,menu.Width,menu.Height));
            bitmap.Save(Path.Combine(result,"tray.png"));
        }
        Log("tray size "+menu.Size+" DPI "+menu.DeviceDpi);
        Send(new{type="tray"});
        await Task.Delay(300);
        if(windows["main"].IsVisible)throw new Exception("Tray hide failed");
        Send(new{type="tray"});
        await Task.Delay(300);
        if(!windows["main"].IsVisible)throw new Exception("Tray restore failed");
        Log("tray toggle true");
        await p.ExecuteScriptAsync("(async()=>{const d=desktop;window.hostOK=await d.setAutostart(true)&&(await d.getState()).autostart&&!await d.setAutostart(false)&&await d.openDataFolder()&&!await d.openLogs()})().catch(e=>window.hostOK=String(e))");
        await Task.Delay(500);
        await Check("nativeSettings","window.hostOK===true");
        await p.ExecuteScriptAsync("document.querySelector('.lib-card [data-act=findRes]').click()");
        await Task.Delay(550);
        await Check("rssButton","!!document.querySelector('[data-op=rss]:enabled')");
        await p.ExecuteScriptAsync("document.querySelector('#groupFilter').value='测试组';document.querySelector('#groupFilter').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('[data-op=rss]').click()");
        await Task.Delay(350);
        await Check("rssPreview","document.querySelector('#decisionBody').innerText.includes('测试番剧')&&document.querySelectorAll('[data-op=rss]').length===1");
        await p.ExecuteScriptAsync("document.querySelector('.rss-mode[data-mode=auto]').click()");
        await Check("rssDraft","document.querySelector('#decisionOK').disabled===false&&document.querySelector('.rss-preview').textContent.includes('1080p')");
        await p.ExecuteScriptAsync("(()=>{const f=document.querySelectorAll('.rss-editor input');f[0].value='高清';f[1].value='简繁 1080p';f[2].value='11';f[2].dispatchEvent(new Event('input',{bubbles:true}))})()");
        await Check("rssExclude","!document.querySelector('#decisionOK').disabled&&document.querySelector('.rss-preview').textContent.includes('10 / 11')");
        await p.ExecuteScriptAsync("document.querySelector('.rss-mode[data-mode=existing]').click();document.querySelector('#decision select').value='简日';document.querySelector('#decision select').dispatchEvent(new Event('change'))");
        await Check("rssZero","document.querySelector('.rss-preview').textContent.includes('0 / 11')");
        await p.ExecuteScriptAsync("document.querySelector('#decision select').value='单';document.querySelector('#decisionOK').click()");
        await Task.Delay(550);
        await Check("rssRule","!!document.querySelector('[data-op=rss]:enabled')");
        if(!File.Exists(Path.Combine(Data,"rule-ok")))throw new Exception("Missing RSS rule");
        await p.ExecuteScriptAsync("document.querySelector('[data-act=resClose]').click()");
        await p.ExecuteScriptAsync("document.querySelector('.lib-title[data-id=demo]').click()");
        await Check("edit","document.querySelector('#drawer').offsetHeight>0");
        await Shot("edit",p);
        await p.ExecuteScriptAsync("window.testField=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}))}; testField('fRepType','none');document.querySelector('#scrim').click();document.querySelector('.lib-title[data-id=demo]').click()");
        await Check("cancelRepeat","document.querySelector('#fRepType').value==='weekly'");
        await p.ExecuteScriptAsync("document.querySelector('[data-wd=\"5\"]').click();testField('fEndMode','until')");
        await Check("keepWeekday","document.querySelector('[data-wd=\"5\"]').classList.contains('on')");
        await p.ExecuteScriptAsync("testField('fPauseFrom','2026-10-12');testField('fPauseTo','2026-10-05');document.querySelector('[data-act=save]').click()");
        await Check("invalidPause","document.querySelector('#drawer').offsetHeight>0");
        await p.ExecuteScriptAsync("testField('fPauseTo','2026-10-18');testField('fEndUntil','2027-03-01');testField('fProg','12');document.querySelector('[data-act=save]').click()");
        await Task.Delay(500);
        await p.ExecuteScriptAsync("desktop.load().then(d=>window.doneOK=d.tasks.find(t=>t.id==='demo')?.media.status==='done')");
        await Task.Delay(350);
        await Check("manualDone","window.doneOK");
        await p.ExecuteScriptAsync("document.querySelector('.lib-title[data-id=demo]').click();testField('fProg','0');document.querySelector('[data-mst=watching]').click();document.querySelector('[data-act=save]').click()");
        await Task.Delay(550);
        await p.ExecuteScriptAsync("document.querySelector('[data-act=closeDrawer]').click();document.querySelector('[data-view=tags]').click()");
        await Check("tags","document.querySelector('#tagsView').offsetHeight>0");
        await Shot("tags",p);
        await p.ExecuteScriptAsync("document.querySelector('[data-view=anime]').click()");
        await p.ExecuteScriptAsync("desktop.library(true).then(x=>window.scanOK=x.online&&x.files.length===1&&x.files[0].ep===1&&x.feeds[0].uid==='demo'&&x.downloads[0].percent===68);document.querySelector('#localOpen').click()");
        await Task.Delay(650);
        await Check("library","window.scanOK && document.querySelector('#shelf').open");
        await Shot("library",p);
        await p.ExecuteScriptAsync("document.querySelector('#shut').click()");
        await p.ExecuteScriptAsync("document.querySelector('#btnMenu').click()");
        foreach(var tab in new[]{"general","downloads","notify","data","about"}){
            await p.ExecuteScriptAsync($"document.querySelector('[data-set-tab={tab}]').click()");
            await Check(tab,$"document.querySelector('[data-set-panel={tab}]').offsetHeight>0");
            await Shot(tab,p);
        }
        await p.ExecuteScriptAsync("document.querySelector('[data-act=setClose]').click();desktop.showWidget()");
        for(int i=0;i<40&&!pages.ContainsKey("widget");i++)await Task.Delay(150);
        await Task.Delay(650);
        await Shot("widget",pages["widget"]);
        // Verify 2020+ quarter selector, Add Anime modal, and Dark Mode parity (main + RSS modal + widget + tray)
        await Check("quarter2020","document.querySelector('#seaQuarter option')?.value==='202001'");
        await p.ExecuteScriptAsync("document.querySelector('#btnAddAnime').click()");
        await Task.Delay(250);
        await Check("addModal","document.querySelector('#addModal').offsetHeight>0");
        await Shot("add-anime",p);
        await p.ExecuteScriptAsync("document.querySelector('[data-act=closeAddModal]').click()");
        await Check("addModalClosed","document.querySelector('#addModal').offsetHeight===0");
        await p.ExecuteScriptAsync("document.querySelector('[data-view=season]').click()");
        await Task.Delay(250);
        await Shot("season",p);
        await p.ExecuteScriptAsync("document.querySelector('[data-view=anime]').click()");
        await p.ExecuteScriptAsync("document.querySelector('#btnMenu').click();document.querySelector('[data-theme-choice=dark]').click();document.querySelector('[data-act=setClose]').click()");
        await Task.Delay(450);
        await Check("darkMode","document.documentElement.getAttribute('data-theme')==='dark'");
        if(!isDarkTheme)throw new Exception("Native dark theme did not sync");
        await Shot("home-dark",p);
        await Shot("widget-dark",pages["widget"]);
        var darkMenu=tray.ContextMenuStrip;
        darkMenu.PerformLayout();
        using(var dbit=new Drawing.Bitmap(darkMenu.Width,darkMenu.Height)){
            darkMenu.DrawToBitmap(dbit,new Drawing.Rectangle(0,0,darkMenu.Width,darkMenu.Height));
            dbit.Save(Path.Combine(result,"tray-dark.png"));
        }
        await p.ExecuteScriptAsync("document.querySelector('.lib-card [data-act=findRes]').click()");
        await Task.Delay(500);
        await p.ExecuteScriptAsync("document.querySelector('#groupFilter').value='测试组';document.querySelector('#groupFilter').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('[data-op=rss]').click()");
        await Task.Delay(350);
        await Shot("rss-dark",p);
        await p.ExecuteScriptAsync("document.querySelector('#decision').close();document.querySelector('[data-act=resClose]').click();document.querySelector('#btnMenu').click();document.querySelector('[data-theme-choice=light]').click();document.querySelector('[data-act=setClose]').click()");
        await Task.Delay(250);
        await p.ExecuteScriptAsync("(async()=>{const d=desktop;await d.setWidgetTop(true);await d.setWidgetOpacity(0.75);const s=await d.getState();window.widgetSettings=s.alwaysOnTop&&s.opacity===0.75})()");
        await Task.Delay(400);
        await Check("widgetSettings","window.widgetSettings===true");
        if(!windows["widget"].Topmost)throw new Exception("Widget not topmost");
        if(await pages["widget"].ExecuteScriptAsync("document.body.innerText.includes('68%')")!="true")throw new Exception("Widget did not receive download progress");
        await p.ExecuteScriptAsync("desktop.publishLibrary({issues:[],marker:'test'});desktop.librarySummary().then(s=>window.summaryOK=s.marker==='test')");
        await Task.Delay(300);
        await Check("summary","window.summaryOK");
        await p.ExecuteScriptAsync("(async()=>{const d=window.desktop;const data=await d.load();const test={tasks:[{id:'test',title:'测试番剧'}],settings:{...data.settings,theme:'dark'}};await d.save(test,true);await d.snapshot();const b=await d.exportBackup(test);const r=await d.load();window.testOK=r.tasks[0].id==='test'&&b.preferences!=null&&(await d.listBackups()).length>0;})().catch(e=>window.testOK=String(e))");
        await Task.Delay(900);
        await Check("storage","window.testOK");
        await p.ExecuteScriptAsync("(async()=>{const d=desktop;await d.libraryPrefs({autoSync:'1'});await d.load();window.prefsOK=d.libraryPrefs().autoSync==='1'})()");
        await Task.Delay(350);
        await Check("preferences","window.prefsOK");
        await p.ExecuteScriptAsync("(async()=>{const d=desktop,b=await d.exportBackup(await d.load());await d.save({tasks:[],settings:b.settings},true);const res=await d.importBackup(b);window.restoreOK=res.ok&&(await d.load()).tasks[0].id==='test'})().catch(e=>window.restoreOK=String(e))");
        await Task.Delay(700);
        await Check("restore","window.restoreOK");
        await p.ExecuteScriptAsync("desktop.hideWidget().then(()=>desktop.getState()).then(s=>window.hiddenOK=!s.visible)");
        await Task.Delay(350);
        await Check("hideWidget","window.hiddenOK");
        if(windows["widget"].IsVisible)throw new Exception("Widget still visible");
        File.WriteAllText(Path.Combine(result,"ok.txt"),"passed "+Data);
        Stop();
    }
}
