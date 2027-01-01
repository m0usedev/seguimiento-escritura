using System; using System.Diagnostics; using System.Runtime.InteropServices; using System.Text; using System.Threading;
// Mira y toca la ventana del widget (la de 280 x 196 del proceso indicado). El raton vuelve a su sitio.
static class P {
 [StructLayout(LayoutKind.Sequential)] struct R{public int a,b,c,d;} [StructLayout(LayoutKind.Sequential)] struct T{public int x,y;}
 delegate bool F(IntPtr h, IntPtr l);
 [DllImport("user32.dll")] static extern bool EnumWindows(F f, IntPtr l);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
 [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(T t);
 [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
 [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll")] static extern bool SetCursorPos(int x,int y); [DllImport("user32.dll")] static extern bool GetCursorPos(out T t);
 [DllImport("user32.dll")] static extern void mouse_event(uint f,int x,int y,int d,UIntPtr e);
 [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
 [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
 [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int n);
 // La de los logros no se puede activar (WS_EX_NOACTIVATE): asi se distingue del widget
 static bool DeLogros(IntPtr h){ return (GetWindowLong(h,-20)&0x08000000)!=0; }
 static string N(IntPtr h){ var s=new StringBuilder(99); GetWindowText(h,s,99); if(s.Length==0) GetClassName(h,s,99); return s.ToString(); }
 static IntPtr En(int x,int y){ T t; t.x=x;t.y=y; return GetAncestor(WindowFromPoint(t),2); }
 static void Main(){ SetProcessDPIAware(); string l; Console.WriteLine("lista");
  while((l=Console.ReadLine())!=null){ var a=l.Split('|'); uint pid=uint.Parse(a[1]); IntPtr w=IntPtr.Zero, b=IntPtr.Zero; R r=new R();
   EnumWindows((h,_)=>{ uint p; GetWindowThreadProcessId(h,out p); if(p==pid){ var c=new StringBuilder(99); GetClassName(h,c,99); if(c.ToString()=="tray_icon_app") b=h; R q; GetWindowRect(h,out q); if(IsWindowVisible(h)&&!DeLogros(h)&&q.c-q.a>200&&q.c-q.a<600&&q.d-q.b<900){ w=h; r=q; } } return true; },IntPtr.Zero);
   if(a[0]=="toca"){ int X=r.a+(r.c-r.a)*int.Parse(a[2])/100, Y=r.b+(r.d-r.b)*int.Parse(a[3])/100; if(En(X,Y)!=w){ Console.WriteLine("no se pulsa: hay otra ventana"); continue; } T o; GetCursorPos(out o); SetCursorPos(X,Y); Thread.Sleep(60); mouse_event(2,0,0,0,UIntPtr.Zero); Thread.Sleep(60); mouse_event(4,0,0,0,UIntPtr.Zero); Thread.Sleep(60); SetCursorPos(o.x,o.y); Console.WriteLine("ok"); continue; }
   if(a[0]=="tecla"){ keybd_event(byte.Parse(a[2]),0,0,UIntPtr.Zero); keybd_event(byte.Parse(a[2]),0,2,UIntPtr.Zero); Console.WriteLine("ok"); continue; }
   if(a[0]=="captura"){ using(var b2=new System.Drawing.Bitmap(420,420)) { using(var g=System.Drawing.Graphics.FromImage(b2)) g.CopyFromScreen(r.a-10,r.b-10,0,0,b2.Size); b2.Save(a[2]); } Console.WriteLine("ok"); continue; }
   if(a[0]=="bandeja") Console.WriteLine(b!=IntPtr.Zero&&PostMessage(b,6002,IntPtr.Zero,new IntPtr(0x202)));
   else if((a[0]=="clic"||a[0]=="arrastra")&&En(r.a+60,r.b+(r.d-r.b)*22/100)!=w) Console.WriteLine("no se pulsa: hay otra ventana"); else if(a[0]=="clic"||a[0]=="arrastra"){ T o; GetCursorPos(out o); SetCursorPos(r.a+60,r.b+ (r.d-r.b)*22/100); Thread.Sleep(60); mouse_event(2,0,0,0,UIntPtr.Zero); Thread.Sleep(60); if(a[0]=="arrastra"){ for(int i=1;i<=10;i++){ mouse_event(1,3,0,0,UIntPtr.Zero); Thread.Sleep(15);} } mouse_event(4,0,0,0,UIntPtr.Zero); Thread.Sleep(60); SetCursorPos(o.x,o.y); Console.WriteLine("ok"); }
   else { int y=r.b+(r.d-r.b)*85/100; Console.WriteLine("{\"widget\":"+(w!=IntPtr.Zero?"true":"false")+",\"x\":"+r.a+",\"y\":"+r.b+",\"abajo\":\""+(En(r.a+60,y)==w?"WIDGET":N(En(r.a+60,y)))+"\",\"alLado\":\""+N(En(r.c+30,y))+"\",\"foco\":\""+(GetForegroundWindow()==w?"WIDGET":N(GetForegroundWindow()))+"\"}"); } } } }
