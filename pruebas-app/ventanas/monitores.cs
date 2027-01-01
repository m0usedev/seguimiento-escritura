using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text; using System.Threading;
// Donde esta el widget en pixeles reales, arrastrarlo y traer delante una ventana de un proceso mio.
static class P {
 [StructLayout(LayoutKind.Sequential)] struct R{public int a,b,c,d;} [StructLayout(LayoutKind.Sequential)] struct T{public int x,y;}
 [StructLayout(LayoutKind.Sequential)] struct M{public int n; public R t; public R l; public int f;}
 delegate bool F(IntPtr h, IntPtr l); delegate bool G(IntPtr m, IntPtr d, ref R r, IntPtr l);
 [DllImport("user32.dll")] static extern bool EnumWindows(F f, IntPtr l);
 [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr a, IntPtr b, G g, IntPtr l);
 [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref M i);
 [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr m, int t, out uint x, out uint y);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
 [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r); [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(T t); [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
 [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
 [DllImport("user32.dll")] static extern bool SetCursorPos(int x,int y); [DllImport("user32.dll")] static extern bool GetCursorPos(out T t);
 [DllImport("user32.dll")] static extern void mouse_event(uint f,int x,int y,int d,UIntPtr e); [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
 [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);
 [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int n);
 // La de los logros no se puede activar (WS_EX_NOACTIVATE): asi se distingue del widget
 static bool DeLogros(IntPtr h){ return (GetWindowLong(h,-20)&0x08000000)!=0; }
 static IntPtr W(uint pid,bool grande,out R r){ IntPtr w=IntPtr.Zero; R q0=new R(); EnumWindows((h,_)=>{ uint p; GetWindowThreadProcessId(h,out p); if(p==pid&&IsWindowVisible(h)&&!DeLogros(h)&&w==IntPtr.Zero){ R q; GetWindowRect(h,out q); int an=q.c-q.a, al=q.d-q.b; if(grande? GetWindowTextLength(h)>0&&an>300 : an>=200&&an<900&&al>=90){ w=h;q0=q; } } return true; },IntPtr.Zero); r=q0; return w; }
 // Todas las ventanas a la vista de un proceso, y un clic en un punto que tiene que ser suyo
 static string Todas(uint pid){ var s=new List<string>(); EnumWindows((h,_)=>{ uint p; GetWindowThreadProcessId(h,out p); R q; GetWindowRect(h,out q); if(p==pid&&IsWindowVisible(h)&&q.c>q.a&&q.d>q.b) s.Add("{\"x\":"+q.a+",\"y\":"+q.b+",\"ancho\":"+(q.c-q.a)+",\"alto\":"+(q.d-q.b)+",\"foco\":"+(GetForegroundWindow()==h?"true":"false")+"}"); return true; },IntPtr.Zero); return "["+string.Join(",",s)+"]"; }
 static string Pulsa(uint pid,int x,int y){ T t; t.x=x; t.y=y; uint p; GetWindowThreadProcessId(GetAncestor(WindowFromPoint(t),2),out p); if(p!=pid) return "tapado"; T o; GetCursorPos(out o); SetCursorPos(x,y); Thread.Sleep(80); mouse_event(2,0,0,0,UIntPtr.Zero); Thread.Sleep(50); mouse_event(4,0,0,0,UIntPtr.Zero); Thread.Sleep(80); SetCursorPos(o.x,o.y); return "ok"; }
 static void Main(){ SetProcessDpiAwarenessContext(new IntPtr(-4)); string l; Console.WriteLine("lista");
  while((l=Console.ReadLine())!=null){ var a=l.Split('|'); R r;
   if(a[0]=="monitores"){ var s=new List<string>(); EnumDisplayMonitors(IntPtr.Zero,IntPtr.Zero,(IntPtr m,IntPtr d,ref R q,IntPtr _)=>{ var i=new M(); i.n=40; GetMonitorInfo(m,ref i); uint x,y; GetDpiForMonitor(m,0,out x,out y); s.Add("{\"x\":"+i.t.a+",\"y\":"+i.t.b+",\"ancho\":"+(i.t.c-i.t.a)+",\"alto\":"+(i.t.d-i.t.b)+",\"lx\":"+i.l.a+",\"ly\":"+i.l.b+",\"lan\":"+(i.l.c-i.l.a)+",\"lal\":"+(i.l.d-i.l.b)+",\"dpi\":"+x+",\"principal\":"+((i.f&1)==1?"true":"false")+"}"); return true; },IntPtr.Zero); Console.WriteLine("["+string.Join(",",s)+"]"); continue; }
   uint pid=uint.Parse(a[1]);
   if(a[0]=="delante"){ var g=W(pid,true,out r); bool ok=false; for(int i=0;i<15&&!ok;i++){ keybd_event(0x12,0,0,UIntPtr.Zero); SetForegroundWindow(g); keybd_event(0x12,0,2,UIntPtr.Zero); Thread.Sleep(100); ok=GetForegroundWindow()==g; } Console.WriteLine(ok); continue; }
   if(a[0]=="ventanas"){ Console.WriteLine(Todas(pid)); continue; }
   if(a[0]=="pulsa"){ Console.WriteLine(Pulsa(pid,int.Parse(a[2]),int.Parse(a[3]))); continue; }
   var w=W(pid,false,out r); if(w==IntPtr.Zero){ Console.WriteLine("null"); continue; }
   if(a[0]=="raton"){ SetCursorPos(r.a+int.Parse(a[2]),r.b+int.Parse(a[3])); mouse_event(1,1,0,0,UIntPtr.Zero); T t; GetCursorPos(out t); Console.WriteLine(GetAncestor(WindowFromPoint(t),2)==w?"encima":"fuera"); continue; }
   if(a[0]=="arrastra"){ int X=r.a+int.Parse(a[2]), Y=r.b+int.Parse(a[3]), dx=int.Parse(a[4]), dy=int.Parse(a[5]); T t; t.x=X;t.y=Y; if(GetAncestor(WindowFromPoint(t),2)!=w){ Console.WriteLine("tapado"); continue; } T o; GetCursorPos(out o); SetCursorPos(X,Y); Thread.Sleep(80); mouse_event(2,0,0,0,UIntPtr.Zero); Thread.Sleep(120); for(int i=1;i<=12;i++){ SetCursorPos(X+dx*i/12,Y+dy*i/12); Thread.Sleep(20);} Thread.Sleep(80); mouse_event(4,0,0,0,UIntPtr.Zero); Thread.Sleep(150); SetCursorPos(o.x,o.y); Console.WriteLine("ok"); continue; }
   Console.WriteLine("{\"x\":"+r.a+",\"y\":"+r.b+",\"ancho\":"+(r.c-r.a)+",\"alto\":"+(r.d-r.b)+"}"); } } }
