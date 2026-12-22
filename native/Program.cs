using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Text.Json;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Input;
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
    readonly Forms.NotifyIcon tray=new();
    readonly Process worker=new();
    readonly Dictionary<string,Window> windows=new();
    readonly Dictionary<string,CoreWebView2> pages=new();
    readonly UTF8Encoding utf=new(false);
    CoreWebView2Environment browser;
    bool closing,testing;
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
    void Log(string line){File.AppendAllText(Path.Combine(Data,"host.log"),DateTime.Now+" "+line+Environment.NewLine);}
    void Fail(Exception ex){
        Log(ex.ToString());
        if(!testing)MessageBox.Show(ex.Message,"追番本");
        Stop(1);
    }
    void Stop(int code=0){
        if(closing)return;
        closing=true;
        SystemEvents.DisplaySettingsChanged-=DisplaysChanged;
        noticeTimer.Stop();tray.Visible=false;tray.Dispose();
        if(started && !worker.HasExited)worker.StandardInput.Close();
        Shutdown(code);
    }
    object Displays()=>Forms.Screen.AllScreens.OrderByDescending(s=>s.Primary).Select(s=>{
        var r=s.WorkingArea;
        var scale=Forms.Screen.PrimaryScreen.Bounds.Width/SystemParameters.PrimaryScreenWidth;
        return new{workArea=new{x=r.X/scale,y=r.Y/scale,width=r.Width/scale,height=r.Height/scale}};
    }).ToArray();
    void DisplaysChanged(object sender,EventArgs e)=>Dispatcher.InvokeAsync(()=>Send(new{type="screens",displays=Displays()}));
    void Send(object data){
        if(closing||!started||worker.HasExited)return;
        try{worker.StandardInput.WriteLine(JsonSerializer.Serialize(data));}
        catch(IOException err){Fail(err);}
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
        // Only follow upgrades of the configured, publisher-matched Windows package.

        var prefix=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"WindowsApps","OpenAI.CodexPrimaryRuntime.");
        if(configured.StartsWith(prefix,StringComparison.OrdinalIgnoreCase)&&configured.EndsWith(@"__3k8sg7r9htsxt\dependencies\node\bin\node.exe",StringComparison.OrdinalIgnoreCase)){
            try{
                var packages=new Windows.Management.Deployment.PackageManager().FindPackagesForUser("");
                foreach(var pkg in packages.Where(x=>x.Id.Name.StartsWith("OpenAI.CodexPrimaryRuntime.")&&x.Id.PublisherId=="3k8sg7r9htsxt")
                    .OrderByDescending(x=>x.InstalledDate)){
                    var candidate=Path.Combine(pkg.InstalledLocation.Path,@"dependencies\node\bin\node.exe");
                    if(File.Exists(candidate))return candidate;
                }
            }catch(Exception e){Debug.WriteLine(e.Message);}
        }
        throw new FileNotFoundException("需要 Node.js 22 或 24。请安装到默认位置，或设置 ZFB_NODE 为 node.exe 的完整路径。");
    }
    bool started;
    async Task Start(string[] args){
        var options=new CoreWebView2EnvironmentOptions();
        if(args.Contains("--no-gpu")||args.Contains("--disable-gpu")||Environment.GetEnvironmentVariable("TODO_NO_GPU")=="1")
            options.AdditionalBrowserArguments="--disable-gpu";
        var proxy=Environment.GetEnvironmentVariable("HTTPS_PROXY");
        if(string.IsNullOrWhiteSpace(proxy))proxy=Environment.GetEnvironmentVariable("HTTP_PROXY");
        if(Uri.TryCreate(proxy,UriKind.Absolute,out var u)&&(u.Scheme=="http"||u.Scheme=="https")&&u.Host.Length>0)
            options.AdditionalBrowserArguments+=" --proxy-server="+u.Scheme+"://"+u.Authority;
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
    async Task Read(){
        try{
            while(!closing&&await worker.StandardOutput.ReadLineAsync() is string line){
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
    void Menu(JsonElement items){
        var menu=new TrayMenu();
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
        case "restore":w.WindowState=WindowState.Normal;break;
        case "maximize":w.WindowState=WindowState.Maximized;break;
        case "show":w.Show();break;
        case "hide":w.Hide();break;
        case "top":w.Topmost=B(m,"on");break;
        case "focus":if(!testing)w.Activate();break;
        case "tip":tray.Text=S(m,"text");break;
        case "menu":Menu(m.GetProperty("menu"));break;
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
        }
        // Only the transparent widget needs WPF composition. The main view owns the entire client area.
        IWebView2 view=widget?new WebView2CompositionControl():new WebView2();
        if(widget)view.DefaultBackgroundColor=Drawing.Color.Transparent;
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
