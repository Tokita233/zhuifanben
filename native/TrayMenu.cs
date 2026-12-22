using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Windows.Forms;

// Keep NotifyIcon's focus, keyboard and outside-click handling.
sealed class TrayMenu : ContextMenuStrip {
    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd,int attribute,ref int value,int size);

    public TrayMenu(){
        if(SystemInformation.HighContrast)return;
        ShowImageMargin=false;
        ShowCheckMargin=false;
        DropShadowEnabled=true;
        Renderer=new MenuRenderer();
        BackColor=Color.White;
    }
    protected override void OnHandleCreated(EventArgs e){
        base.OnHandleCreated(e);
        if(!SystemInformation.HighContrast && OperatingSystem.IsWindowsVersionAtLeast(10,0,22000)){
            int round=2;
            DwmSetWindowAttribute(Handle,33,ref round,sizeof(int));
        }
    }
    protected override Padding DefaultPadding=>SystemInformation.HighContrast?base.DefaultPadding:new Padding(0,DeviceDpi/8,0,DeviceDpi/8);
    public void Fit(){
        if(SystemInformation.HighContrast)return;
        int Unit(int n)=> (int)Math.Round(n*DeviceDpi/96.0);
        int width=Unit(152), height=Math.Max(Unit(28),Font.Height+Unit(8));
        foreach(ToolStripItem item in Items)
            width=Math.Max(width,TextRenderer.MeasureText(item.Text,Font).Width+Unit(64));
        MinimumSize=new Size(width,0);
        foreach(ToolStripItem item in Items){
            item.AutoSize=false;
            item.Size=new Size(width,item is ToolStripSeparator?Unit(17):height);
        }
    }
    protected override void OnDpiChangedAfterParent(EventArgs e){
        base.OnDpiChangedAfterParent(e);
        Fit();
    }
    sealed class MenuRenderer:ToolStripRenderer{
        protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e)=>e.Graphics.Clear(Color.White);
        protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e){
            float scale=e.ToolStrip.DeviceDpi/96f;
            var g=e.Graphics;
            var state=g.Save();
            g.ScaleTransform(scale,scale);
            g.SmoothingMode=SmoothingMode.AntiAlias;
            float w=e.Item.Width/scale,h=e.Item.Height/scale;
            if(e.Item.Selected){
                using var path=new GraphicsPath();
                path.AddArc(5,1,9,9,180,90);
                path.AddArc(w-14,1,9,9,270,90);
                path.AddArc(w-14,h-10,9,9,0,90);
                path.AddArc(5,h-10,9,9,90,90);
                path.CloseFigure();
                using var fill=new SolidBrush(Color.FromArgb(237,244,252));
                g.FillPath(fill,path);
            }
            if(e.Item is ToolStripMenuItem {Checked:true}){
                using var pen=new Pen(Color.FromArgb(96,96,96),1.8f){LineJoin=LineJoin.Round};
                g.DrawLines(pen,new PointF[]{new(22,h/2),new(25,h/2+3),new(32,h/2-4)});
            }
            g.Restore(state);
        }
        protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e){
            int left=(int)Math.Round(47*e.ToolStrip.DeviceDpi/96.0);
            var rect=new Rectangle(left,0,e.Item.Width-left,e.Item.Height);
            TextRenderer.DrawText(e.Graphics,e.Text,e.TextFont,rect,Color.FromArgb(25,25,25),
                TextFormatFlags.VerticalCenter|TextFormatFlags.SingleLine|TextFormatFlags.NoPrefix);
        }
        protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e){
            using var pen=new Pen(Color.FromArgb(212,225,243));
            int y=e.Item.Height/2;
            e.Graphics.DrawLine(pen,0,y,e.Item.Width,y);
        }
    }
}
