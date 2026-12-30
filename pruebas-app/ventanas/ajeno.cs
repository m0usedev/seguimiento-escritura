using System; using System.Drawing; using System.Runtime.InteropServices; using System.Threading; using System.Windows.Forms;
[assembly: System.Reflection.AssemblyTitle("Programa ajeno")]
// Ventana normal, con su bucle de mensajes; las ordenes llegan por stdin en otro hilo.
class V:Form { public TextBox t=new TextBox{Multiline=true,Dock=DockStyle.Fill};
 public V(){ Text="Programa ajeno"; StartPosition=FormStartPosition.Manual; Size=new Size(360,180); Location=new Point(760,60); TopMost=true; Controls.Add(t); }
 protected override void WndProc(ref Message m){ if(m.Msg==0x112 && ((int)m.WParam&0xFFF0)==0xF100) return; base.WndProc(ref m);} }
static class P {
 [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t);
 [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
 static bool Delante(V f, IntPtr h){ for(int i=0;i<10;i++){ if(GetForegroundWindow()==h) return true; keybd_event(0x12,0,0,UIntPtr.Zero); SetForegroundWindow(h); keybd_event(0x12,0,2,UIntPtr.Zero); f.Invoke((Action)(()=>{f.Activate();f.t.Focus();})); Thread.Sleep(100);} return false; }
 static void Ordenes(V f, IntPtr h){ string l; Console.Out.WriteLine("lista");
  while((l=Console.In.ReadLine())!=null){ var a=l.Split('|'); object r="ok";
   if(a[0]=="delante") r=Delante(f,h);
   if(a[0]=="teclas"){ if(!Delante(f,h)) r="sin foco"; else { int n=int.Parse(a[1]); for(int i=0;i<n;i++) foreach(char c in a[2]){ byte k=(byte)char.ToUpper(c); if(GetForegroundWindow()!=h){r="foco perdido";break;} keybd_event(k,0,0,UIntPtr.Zero); keybd_event(k,0,2,UIntPtr.Zero); Thread.Sleep(4);} } }
   if(a[0]=="mensaje"){ var e=FindWindowEx(new IntPtr(-3),IntPtr.Zero,"SeguimientoEscrituraEscucha",null); r= e!=IntPtr.Zero && PostMessage(e,Convert.ToUInt32(a[1],16),new IntPtr(int.Parse(a[2])),IntPtr.Zero); }
   if(a[0]=="fin") break;
   Console.Out.WriteLine(r); }
  Environment.Exit(0); }
 [STAThread] static void Main(){ var f=new V(); f.Shown+=(s,e)=>{ var h=f.Handle; new Thread(()=>Ordenes(f,h)){IsBackground=true}.Start(); }; Application.Run(f); } }
