//go:build windows

package services

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"unsafe"
)

const (
	WM_DEVICECHANGE          = 0x0219
	DBT_DEVICEARRIVAL        = 0x8000
	DBT_DEVICEREMOVECOMPLETE = 0x8004
	DBT_DEVTYP_VOLUME        = 0x00000002

	DRIVE_UNKNOWN     = 0
	DRIVE_NO_ROOT_DIR = 1
	DRIVE_REMOVABLE   = 2
	DRIVE_FIXED       = 3
	DRIVE_REMOTE      = 4
	DRIVE_CDROM       = 5
	DRIVE_RAMDISK     = 6
)

var (
	moduser32   = syscall.NewLazyDLL("user32.dll")
	modkernel32 = syscall.NewLazyDLL("kernel32.dll")

	procRegisterClassExW      = moduser32.NewProc("RegisterClassExW")
	procCreateWindowExW       = moduser32.NewProc("CreateWindowExW")
	procDefWindowProcW        = moduser32.NewProc("DefWindowProcW")
	procGetMessageW           = moduser32.NewProc("GetMessageW")
	procTranslateMessage      = moduser32.NewProc("TranslateMessage")
	procDispatchMessageW      = moduser32.NewProc("DispatchMessageW")
	procDestroyWindow         = moduser32.NewProc("DestroyWindow")
	procGetModuleHandleW      = modkernel32.NewProc("GetModuleHandleW")
	procGetLogicalDrives      = modkernel32.NewProc("GetLogicalDrives")
	procGetDriveTypeW         = modkernel32.NewProc("GetDriveTypeW")
	procGetVolumeInformationW = modkernel32.NewProc("GetVolumeInformationW")
	procSetFileAttributesW    = modkernel32.NewProc("SetFileAttributesW")

	listenerOnce sync.Once
)

type devBroadcastHdr struct {
	dbch_size       uint32
	dbch_devicetype uint32
	dbch_reserved   uint32
}

type devBroadcastVolume struct {
	dbcv_size       uint32
	dbcv_devicetype uint32
	dbcv_reserved   uint32
	dbcv_unitmask   uint32
	dbcv_flags      uint16
}

type wndclassexw struct {
	cbSize        uint32
	style         uint32
	lpfnWndProc   uintptr
	cbClsExtra    int32
	cbWndExtra    int32
	hInstance     uintptr
	hIcon         uintptr
	hCursor       uintptr
	hbrBackground uintptr
	lpszMenuName  *uint16
	lpszClassName *uint16
	hIconSm       uintptr
}

type winMsg struct {
	hwnd    uintptr
	message uint32
	wParam  uintptr
	lParam  uintptr
	time    uint32
	pt      struct{ x, y int32 }
}

func setHiddenFile(path string) {
	ptr, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return
	}
	const FILE_ATTRIBUTE_HIDDEN = 0x2
	_, _, _ = procSetFileAttributesW.Call(uintptr(unsafe.Pointer(ptr)), uintptr(FILE_ATTRIBUTE_HIDDEN))
}

func getAvailableDriveRoots() []string {
	ret, _, _ := procGetLogicalDrives.Call()
	mask := uint32(ret)

	var drives []string
	for i := 0; i < 26; i++ {
		if (mask & (1 << i)) != 0 {
			letter := byte('A' + i)
			root := string(letter) + ":/"
			if IsBlacklistedDrive(root) {
				continue
			}
			drives = append(drives, root)
		}
	}
	return drives
}

func isDriveRemovableOrExternal(driveRoot string) bool {
	if IsBlacklistedDrive(driveRoot) {
		return false
	}

	clean := filepath.Clean(driveRoot)
	if !strings.HasSuffix(clean, "\\") && !strings.HasSuffix(clean, "/") {
		clean += "\\"
	}
	ptr, err := syscall.UTF16PtrFromString(clean)
	if err != nil {
		return false
	}

	ret, _, _ := procGetDriveTypeW.Call(uintptr(unsafe.Pointer(ptr)))
	driveType := uint32(ret)

	if driveType == DRIVE_REMOVABLE || driveType == DRIVE_REMOTE || driveType == DRIVE_RAMDISK {
		return true
	}

	// For fixed drives: if it's NOT the Windows system drive (e.g. C:),
	// it's an external SSD/HDD or secondary storage volume
	if driveType == DRIVE_FIXED {
		systemDrive := strings.ToUpper(os.Getenv("SystemDrive"))
		if systemDrive == "" {
			systemDrive = "C:"
		}
		driveVol := strings.ToUpper(filepath.VolumeName(clean))
		if driveVol != "" && !strings.HasPrefix(driveVol, systemDrive) {
			return true
		}
	}

	return false
}

func getDriveLabel(driveRoot string) string {
	clean := filepath.Clean(driveRoot)
	if !strings.HasSuffix(clean, "\\") && !strings.HasSuffix(clean, "/") {
		clean += "\\"
	}
	rootPtr, err := syscall.UTF16PtrFromString(clean)
	if err != nil {
		return ""
	}

	var volumeName [256]uint16
	var fsName [256]uint16
	var serialNumber uint32
	var maxComponentLen uint32
	var flags uint32

	ret, _, _ := procGetVolumeInformationW.Call(
		uintptr(unsafe.Pointer(rootPtr)),
		uintptr(unsafe.Pointer(&volumeName[0])),
		uintptr(len(volumeName)),
		uintptr(unsafe.Pointer(&serialNumber)),
		uintptr(unsafe.Pointer(&maxComponentLen)),
		uintptr(unsafe.Pointer(&flags)),
		uintptr(unsafe.Pointer(&fsName[0])),
		uintptr(len(fsName)),
	)

	if ret == 0 {
		return ""
	}

	return syscall.UTF16ToString(volumeName[:])
}

// StartNativeDriveListener starts the native Win32 WM_DEVICECHANGE message listener.
func StartNativeDriveListener() {
	listenerOnce.Do(func() {
		go runWindowsMessageLoop()
	})
}

func runWindowsMessageLoop() {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()

	hInst, _, _ := procGetModuleHandleW.Call(0)
	className, _ := syscall.UTF16PtrFromString(fmt.Sprintf("RefVaultListener_%d", os.Getpid()))

	wndProcCallback := syscall.NewCallback(func(hwnd uintptr, uMsg uint32, wParam, lParam uintptr) uintptr {
		if uMsg == WM_DEVICECHANGE {
			handleDeviceChangeEvent(wParam, lParam)
		}
		r, _, _ := procDefWindowProcW.Call(hwnd, uintptr(uMsg), wParam, lParam)
		return r
	})

	var wc wndclassexw
	wc.cbSize = uint32(unsafe.Sizeof(wc))
	wc.lpfnWndProc = wndProcCallback
	wc.hInstance = hInst
	wc.lpszClassName = className

	atom, _, _ := procRegisterClassExW.Call(uintptr(unsafe.Pointer(&wc)))
	if atom == 0 {
		// Failed to register window class
		return
	}

	windowTitle, _ := syscall.UTF16PtrFromString("RefVaultDeviceWatcher")
	hwnd, _, _ := procCreateWindowExW.Call(
		0,
		uintptr(unsafe.Pointer(className)),
		uintptr(unsafe.Pointer(windowTitle)),
		0,
		0, 0, 0, 0,
		0,
		0,
		hInst,
		0,
	)

	if hwnd == 0 {
		return
	}

	driveService := GetDriveService()
	driveService.SetListening(true)
	defer func() {
		driveService.SetListening(false)
		_, _, _ = procDestroyWindow.Call(hwnd)
	}()

	var m winMsg
	for {
		ret, _, _ := procGetMessageW.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(ret) <= 0 {
			break
		}
		_, _, _ = procTranslateMessage.Call(uintptr(unsafe.Pointer(&m)))
		_, _, _ = procDispatchMessageW.Call(uintptr(unsafe.Pointer(&m)))
	}
}

func handleDeviceChangeEvent(wParam, lParam uintptr) {
	if wParam == DBT_DEVICEARRIVAL || wParam == DBT_DEVICEREMOVECOMPLETE {
		driveService := GetDriveService()
		var affectedDrives []string

		if lParam != 0 {
			hdr := (*devBroadcastHdr)(unsafe.Pointer(lParam))
			if hdr.dbch_devicetype == DBT_DEVTYP_VOLUME {
				vol := (*devBroadcastVolume)(unsafe.Pointer(lParam))
				unitmask := vol.dbcv_unitmask
				for i := 0; i < 26; i++ {
					if (unitmask & (1 << i)) != 0 {
						letter := byte('A' + i)
						affectedDrives = append(affectedDrives, string(letter)+":/")
					}
				}
			}
		}

		// Not about a volume (e.g. a serial port): compare with the drives that
		// are really there instead of reporting every drive as changed.
		if len(affectedDrives) == 0 {
			driveService.pollDrives()
			return
		}

		for _, drive := range affectedDrives {
			if IsBlacklistedDrive(drive) {
				continue
			}
			if wParam == DBT_DEVICEARRIVAL {
				driveService.OnDriveArrival(drive)
			} else {
				driveService.OnDriveRemoval(drive)
			}
		}
	}
}

// mountRootForPath is only reached for paths without a volume name, which on Windows
// means rooted-but-driveless paths; treat them as living on the root.
func mountRootForPath(path string) string {
	return "/"
}
