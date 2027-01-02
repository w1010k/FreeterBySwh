param([string]$Program, [string]$Arguments, [string]$Log, [int]$Seconds, [long]$Processors = 0)
Add-Type @"
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

public class SeparateDesktop {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct StartupInfo {
    public int size; public string reserved; public string desktop; public string title;
    public int x, y, width, height, columns, rows, fill, flags; public short show, reservedSize;
    public IntPtr reservedData, input, output, error;
  }
  [StructLayout(LayoutKind.Sequential)] struct ProcessInfo { public IntPtr process, thread; public int processId, threadId; }
  [StructLayout(LayoutKind.Sequential)] struct SecurityAttributes { public int size; public IntPtr descriptor; public int inherit; }
  [StructLayout(LayoutKind.Sequential)]
  struct JobLimits {
    public long processTime, jobTime; public uint flags; public UIntPtr minSet, maxSet; public uint activeProcesses;
    public UIntPtr affinity; public uint priority, scheduling;
    public ulong reads, writes, others, readBytes, writeBytes, otherBytes;
    public UIntPtr processMemory, jobMemory, peakProcessMemory, peakJobMemory;
  }

  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr CreateDesktop(string name, IntPtr device, IntPtr mode, int flags, uint access, IntPtr security);
  [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CreateProcess(string program, StringBuilder command, IntPtr processSecurity, IntPtr threadSecurity, bool inherit, uint flags,
    IntPtr environment, string folder, ref StartupInfo startup, out ProcessInfo process);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr CreateFile(string name, uint access, uint share, ref SecurityAttributes security, uint creation, uint flags, IntPtr template);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateJobObject(IntPtr security, string name);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int kind, ref JobLimits limits, int size);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32.dll")] static extern bool TerminateJobObject(IntPtr job, uint code);
  [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr process, uint code);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetProcessAffinityMask(IntPtr process, IntPtr processors);
  [DllImport("kernel32.dll")] static extern uint ResumeThread(IntPtr thread);
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle, uint ms);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);

  const uint GenericWrite = 0x40000000, CreateAlways = 2, AllDesktopRights = 0x1FF, Suspended = 0x4, NoWindow = 0x08000000, KillOnClose = 0x2000;
  const int UseHandles = 0x100, ExtendedLimits = 9;

  static void Check(bool isDone, string what) { if (!isDone) throw new Win32Exception(Marshal.GetLastWin32Error(), what); }

  public static string Run(string command, string log, int seconds, long processors) {
    string name = "acedeck-app-test-" + System.Diagnostics.Process.GetCurrentProcess().Id;
    IntPtr desktop = CreateDesktop(name, IntPtr.Zero, IntPtr.Zero, 0, AllDesktopRights, IntPtr.Zero);
    Check(desktop != IntPtr.Zero, "CreateDesktop");
    IntPtr job = CreateJobObject(IntPtr.Zero, null);
    Check(job != IntPtr.Zero, "CreateJobObject");
    var limits = new JobLimits { flags = KillOnClose };
    Check(SetInformationJobObject(job, ExtendedLimits, ref limits, Marshal.SizeOf(limits)), "SetInformationJobObject");

    var security = new SecurityAttributes { inherit = 1 };
    security.size = Marshal.SizeOf(security);
    IntPtr output = CreateFile(log, GenericWrite, 3, ref security, CreateAlways, 0x80, IntPtr.Zero);
    Check(output != new IntPtr(-1), "CreateFile");
    var startup = new StartupInfo { desktop = "WinSta0\\" + name, flags = UseHandles, output = output, error = output };
    startup.size = Marshal.SizeOf(startup);
    ProcessInfo process;
    Check(CreateProcess(null, new StringBuilder(command), IntPtr.Zero, IntPtr.Zero, true, Suspended | NoWindow, IntPtr.Zero, null, ref startup, out process), "CreateProcess");
    if (!AssignProcessToJobObject(job, process.process)) { TerminateProcess(process.process, 1); Check(false, "AssignProcessToJobObject"); }
    if (processors != 0) Check(SetProcessAffinityMask(process.process, (IntPtr)processors), "SetProcessAffinityMask");
    ResumeThread(process.thread);
    bool isInTime = WaitForSingleObject(process.process, (uint)seconds * 1000) == 0;
    TerminateJobObject(job, 1);
    WaitForSingleObject(process.process, 5000);
    CloseHandle(output); CloseHandle(process.thread); CloseHandle(process.process); CloseHandle(job); CloseDesktop(desktop);
    return isInTime ? "" : "out of time after " + seconds + " seconds";
  }
}
"@
$command = (@($Program) + $Arguments.Split('|') | ForEach-Object { '"' + $_ + '"' }) -join ' '
[SeparateDesktop]::Run($command, $Log, $Seconds, $Processors)
