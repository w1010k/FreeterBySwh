param([long]$Window)
Add-Type @"
using System;
using System.Runtime.InteropServices;

public class WindowInput {
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern uint MapVirtualKey(uint code, uint kind);
  const uint Activate = 6, SetFocus = 7, KillFocus = 8, FrameActivate = 0x86, KeyDown = 0x100, KeyUp = 0x101, MouseMove = 0x200, LeftDown = 0x201, LeftUp = 0x202;

  public static void SetActive(long window, bool isActive) {
    IntPtr target = (IntPtr)window, on = (IntPtr)(isActive ? 1 : 0);
    SendMessage(target, FrameActivate, on, IntPtr.Zero);
    SendMessage(target, Activate, on, IntPtr.Zero);
    SendMessage(target, isActive ? SetFocus : KillFocus, IntPtr.Zero, IntPtr.Zero);
  }
  public static void Click(long window, int x, int y) {
    IntPtr at = (IntPtr)((y << 16) | (x & 0xffff));
    PostMessage((IntPtr)window, MouseMove, IntPtr.Zero, at);
    PostMessage((IntPtr)window, LeftDown, (IntPtr)1, at);
    PostMessage((IntPtr)window, LeftUp, IntPtr.Zero, at);
  }
  public static void Key(long window, int code) {
    uint scan = MapVirtualKey((uint)code, 0);
    PostMessage((IntPtr)window, KeyDown, (IntPtr)code, (IntPtr)(1 | (scan << 16)));
    PostMessage((IntPtr)window, KeyUp, (IntPtr)code, (IntPtr)(1 | (scan << 16) | 0xC0000000L));
  }
}
"@
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $name, $numbers = $line.Split(' ')
  switch ($name) {
    'activate' { [WindowInput]::SetActive($Window, $true) }
    'deactivate' { [WindowInput]::SetActive($Window, $false) }
    'click' { [WindowInput]::Click($Window, [int]$numbers[0], [int]$numbers[1]) }
    'key' { [WindowInput]::Key($Window, [int]$numbers) }
  }
  [Console]::Out.WriteLine('done')
}
