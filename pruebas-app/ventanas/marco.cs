using System; using System.Runtime.InteropServices; using System.Text;
// Maximiza o restaura la ventana con marco del proceso, y dice como esta.
static class P { delegate bool F(IntPtr h, IntPtr l);
 [StructLayout(LayoutKind.Sequential)] struct R{public int a,b,c,d;}
 [DllImport("user32.dll")] static extern bool EnumWindows(F f, IntPtr l);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
 [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h,int n);
 [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
 [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h,int n);
 [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l);
 static void Main(){ Console.WriteLine("lista"); string l; while((l=Console.ReadLine())!=null){ var a=l.Split('|'); uint pid=uint.Parse(a[1]); IntPtr w=IntPtr.Zero;
  EnumWindows((h,_)=>{ uint p; GetWindowThreadProcessId(h,out p); R q; GetWindowRect(h,out q); if(p==pid&&IsWindowVisible(h)&&q.c-q.a>=590) w=h; return true; },IntPtr.Zero);
  if(a[0]=="max") ShowWindow(w,3); if(a[0]=="normal") ShowWindow(w,9); if(a[0]=="cerrar") PostMessage(w,16,IntPtr.Zero,IntPtr.Zero); System.Threading.Thread.Sleep(200); R r; GetWindowRect(w,out r);
  Console.WriteLine("{\"hay\":"+(w!=IntPtr.Zero).ToString().ToLower()+",\"max\":"+IsZoomed(w).ToString().ToLower()+",\"foco\":"+(w!=IntPtr.Zero&&GetForegroundWindow()==w).ToString().ToLower()+",\"ancho\":"+(r.c-r.a)+",\"alto\":"+(r.d-r.b)+"}"); } } }
