//go:build windows

package overlay

import (
	"context"
	"math"
	"runtime"
	"sync"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	user32   = windows.NewLazySystemDLL("user32.dll")
	gdi32    = windows.NewLazySystemDLL("gdi32.dll")
	kernel32 = windows.NewLazySystemDLL("kernel32.dll")
	shcore   = windows.NewLazySystemDLL("shcore.dll")

	procRegisterClassExW    = user32.NewProc("RegisterClassExW")
	procCreateWindowExW     = user32.NewProc("CreateWindowExW")
	procDefWindowProcW      = user32.NewProc("DefWindowProcW")
	procDestroyWindow       = user32.NewProc("DestroyWindow")
	procShowWindow          = user32.NewProc("ShowWindow")
	procSetWindowPos        = user32.NewProc("SetWindowPos")
	procUpdateLayeredWindow = user32.NewProc("UpdateLayeredWindow")
	procPeekMessageW        = user32.NewProc("PeekMessageW")
	procTranslateMessage    = user32.NewProc("TranslateMessage")
	procDispatchMessageW    = user32.NewProc("DispatchMessageW")
	procGetForegroundWindow = user32.NewProc("GetForegroundWindow")
	procGetShellWindow      = user32.NewProc("GetShellWindow")
	procGetClassNameW       = user32.NewProc("GetClassNameW")
	procGetWindowRect       = user32.NewProc("GetWindowRect")
	procMonitorFromWindow   = user32.NewProc("MonitorFromWindow")
	procGetMonitorInfoW     = user32.NewProc("GetMonitorInfoW")
	procGetDpiForMonitor    = shcore.NewProc("GetDpiForMonitor")
	procGetModuleHandleW    = kernel32.NewProc("GetModuleHandleW")
	procCreateCompatibleDC  = gdi32.NewProc("CreateCompatibleDC")
	procCreateDIBSection    = gdi32.NewProc("CreateDIBSection")
	procSelectObject        = gdi32.NewProc("SelectObject")
	procDeleteObject        = gdi32.NewProc("DeleteObject")
	procDeleteDC            = gdi32.NewProc("DeleteDC")
)

const (
	wsPopup           = 0x80000000
	wsExLayered       = 0x00080000
	wsExTransparent   = 0x00000020
	wsExTopmost       = 0x00000008
	wsExToolWindow    = 0x00000080
	wsExNoActivate    = 0x08000000
	swShowNoActivate  = 4
	swpNoMove         = 0x0002
	swpNoSize         = 0x0001
	swpNoActivate     = 0x0010
	ulwAlpha          = 0x00000002
	acSrcOver         = 0x00
	acSrcAlpha        = 0x01
	pmRemove          = 0x0001
	monitorPrimary    = 0x00000001
	mdtEffectiveDpi   = 0
	biRGB             = 0
	dibRGBColors      = 0
	className         = "MalongoBotOverlay"
	frameInterval     = 15 * time.Millisecond
	logicalMargin     = 28.0
	hwndTopmost       = ^uintptr(0) // (HWND)-1
	enterTravelFactor = 1.15        // slide in from slightly below the screen edge
)

type point struct{ X, Y int32 }
type size struct{ CX, CY int32 }
type rect struct{ Left, Top, Right, Bottom int32 }

type monitorInfo struct {
	Size    uint32
	Monitor rect
	Work    rect
	Flags   uint32
}

type blendFunction struct {
	BlendOp             byte
	BlendFlags          byte
	SourceConstantAlpha byte
	AlphaFormat         byte
}

type bitmapInfoHeader struct {
	Size          uint32
	Width         int32
	Height        int32
	Planes        uint16
	BitCount      uint16
	Compression   uint32
	SizeImage     uint32
	XPelsPerMeter int32
	YPelsPerMeter int32
	ClrUsed       uint32
	ClrImportant  uint32
}

type msg struct {
	Hwnd    uintptr
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	Pt      point
	Private uint32
}

type wndClassEx struct {
	Size       uint32
	Style      uint32
	WndProc    uintptr
	ClsExtra   int32
	WndExtra   int32
	Instance   uintptr
	Icon       uintptr
	Cursor     uintptr
	Background uintptr
	MenuName   *uint16
	ClassName  *uint16
	IconSm     uintptr
}

var (
	classOnce sync.Once
	classErr  error
	hInstance uintptr

	showMu  sync.Mutex // serializes Show calls
	mu      sync.Mutex // guards current
	current *running
)

type running struct {
	cancel context.CancelFunc
	done   chan struct{}
}

func registerClass() error {
	classOnce.Do(func() {
		hInstance, _, _ = procGetModuleHandleW.Call(0)
		name, _ := windows.UTF16PtrFromString(className)
		wc := wndClassEx{
			Size:      uint32(unsafe.Sizeof(wndClassEx{})),
			WndProc:   windows.NewCallback(wndProc),
			Instance:  hInstance,
			ClassName: name,
		}
		if r, _, err := procRegisterClassExW.Call(uintptr(unsafe.Pointer(&wc))); r == 0 {
			classErr = err
		}
	})
	return classErr
}

func wndProc(hwnd, message, wParam, lParam uintptr) uintptr {
	r, _, _ := procDefWindowProcW.Call(hwnd, message, wParam, lParam)
	return r
}

// Show displays an alert, replacing the one on screen if there is one. It
// returns once the alert has started; the animation runs in the background.
func Show(a Alert, fallbackLogo []byte) error {
	if err := registerClass(); err != nil {
		return err
	}
	showMu.Lock()
	defer showMu.Unlock()
	Close()

	area, scale := targetArea()
	sc, err := buildScene(a, fallbackLogo, scale)
	if err != nil {
		return err
	}
	if a.Duration <= 0 {
		a.Duration = 6 * time.Second
	}

	ctx, cancel := context.WithCancel(context.Background())
	r := &running{cancel: cancel, done: make(chan struct{})}
	mu.Lock()
	current = r
	mu.Unlock()

	started := make(chan error, 1)
	go func() {
		defer close(r.done)
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()
		animate(ctx, sc, area, scale, a.Duration, started)
	}()
	return <-started
}

// Close removes the alert on screen, if any, and waits for its window to go.
func Close() {
	mu.Lock()
	r := current
	current = nil
	mu.Unlock()
	if r != nil {
		r.cancel()
		<-r.done
	}
}

// targetArea picks the monitor the user is looking at (the one holding the
// foreground window, normally the game) and returns the area to place the
// alert in, plus the monitor's DPI scale.
func targetArea() (rect, float64) {
	fg, _, _ := procGetForegroundWindow.Call()
	hmon, _, _ := procMonitorFromWindow.Call(fg, monitorPrimary)
	mi := monitorInfo{Size: uint32(unsafe.Sizeof(monitorInfo{}))}
	procGetMonitorInfoW.Call(hmon, uintptr(unsafe.Pointer(&mi)))

	area := mi.Work
	// A borderless fullscreen game covers the taskbar: use the whole monitor
	// so the alert sits in the real corner of the screen.
	if fg != 0 && !isDesktop(fg) {
		var wr rect
		procGetWindowRect.Call(fg, uintptr(unsafe.Pointer(&wr)))
		m := mi.Monitor
		if wr.Left <= m.Left && wr.Top <= m.Top && wr.Right >= m.Right && wr.Bottom >= m.Bottom {
			area = m
		}
	}

	scale := 1.0
	var dpiX, dpiY uint32
	if procGetDpiForMonitor.Find() == nil {
		if r, _, _ := procGetDpiForMonitor.Call(hmon, mdtEffectiveDpi, uintptr(unsafe.Pointer(&dpiX)), uintptr(unsafe.Pointer(&dpiY))); r == 0 && dpiX > 0 {
			scale = float64(dpiX) / 96
		}
	}
	return area, scale
}

func isDesktop(hwnd uintptr) bool {
	if shell, _, _ := procGetShellWindow.Call(); shell == hwnd {
		return true
	}
	buf := make([]uint16, 64)
	n, _, _ := procGetClassNameW.Call(hwnd, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	switch windows.UTF16ToString(buf[:n]) {
	case "Progman", "WorkerW", "Shell_TrayWnd":
		return true
	}
	return false
}

func animate(ctx context.Context, sc *scene, area rect, scale float64, dur time.Duration, started chan<- error) {
	w, h := sc.canvas.Bounds().Dx(), sc.canvas.Bounds().Dy()
	margin := int32(math.Round(logicalMargin * scale))
	restX := area.Left + margin
	restY := area.Bottom - margin - int32(h)
	travel := float64(int32(h)+margin) * enterTravelFactor

	name, _ := windows.UTF16PtrFromString(className)
	title, _ := windows.UTF16PtrFromString("MalongoBot")
	hwnd, _, err := procCreateWindowExW.Call(
		wsExLayered|wsExTransparent|wsExTopmost|wsExToolWindow|wsExNoActivate,
		uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(title)),
		wsPopup,
		uintptr(restX), uintptr(restY), uintptr(w), uintptr(h),
		0, 0, hInstance, 0,
	)
	if hwnd == 0 {
		started <- err
		return
	}
	defer procDestroyWindow.Call(hwnd)

	memDC, _, _ := procCreateCompatibleDC.Call(0)
	defer procDeleteDC.Call(memDC)
	bmi := bitmapInfoHeader{
		Size:     uint32(unsafe.Sizeof(bitmapInfoHeader{})),
		Width:    int32(w),
		Height:   -int32(h), // top-down rows
		Planes:   1,
		BitCount: 32,
	}
	var bits unsafe.Pointer
	dib, _, err := procCreateDIBSection.Call(memDC, uintptr(unsafe.Pointer(&bmi)), dibRGBColors, uintptr(unsafe.Pointer(&bits)), 0, 0)
	if dib == 0 {
		started <- err
		return
	}
	defer procDeleteObject.Call(dib)
	old, _, _ := procSelectObject.Call(memDC, dib)
	defer procSelectObject.Call(memDC, old)
	pixels := unsafe.Slice((*byte)(bits), w*h*4)

	started <- nil

	upload := func() {
		// image.RGBA is premultiplied RGBA; the DIB wants premultiplied BGRA.
		src := sc.canvas.Pix
		for i := 0; i < len(pixels); i += 4 {
			pixels[i+0] = src[i+2]
			pixels[i+1] = src[i+1]
			pixels[i+2] = src[i+0]
			pixels[i+3] = src[i+3]
		}
	}

	shown := false
	lastFrame, lastBubble := -1, -1
	sz := size{int32(w), int32(h)}
	srcPt := point{}
	start := time.Now()
	ticker := time.NewTicker(frameInterval)
	defer ticker.Stop()

	for {
		var m msg
		for {
			if r, _, _ := procPeekMessageW.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0, pmRemove); r == 0 {
				break
			}
			procTranslateMessage.Call(uintptr(unsafe.Pointer(&m)))
			procDispatchMessageW.Call(uintptr(unsafe.Pointer(&m)))
		}

		t := time.Since(start)
		if t >= dur {
			return
		}
		drop, float, alpha, bubble := motion(t, dur)

		fi := sc.frameAt(t)
		bi := int(math.Round(bubble * 255))
		if fi != lastFrame || bi != lastBubble {
			sc.draw(fi, uint8(bi))
			upload()
			lastFrame, lastBubble = fi, bi
		}

		pos := point{restX, restY + int32(math.Round(drop*travel+float*scale))}
		blend := blendFunction{BlendOp: acSrcOver, SourceConstantAlpha: uint8(math.Round(alpha * 255)), AlphaFormat: acSrcAlpha}
		procUpdateLayeredWindow.Call(hwnd, 0,
			uintptr(unsafe.Pointer(&pos)), uintptr(unsafe.Pointer(&sz)),
			memDC, uintptr(unsafe.Pointer(&srcPt)), 0,
			uintptr(unsafe.Pointer(&blend)), ulwAlpha)
		if !shown {
			procShowWindow.Call(hwnd, swShowNoActivate)
			procSetWindowPos.Call(hwnd, hwndTopmost, 0, 0, 0, 0, swpNoMove|swpNoSize|swpNoActivate)
			shown = true
		}

		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
