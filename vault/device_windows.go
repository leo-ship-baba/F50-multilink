package main

import (
	"archive/tar"
	"bufio"
	"bytes"
	"compress/gzip"
	"fmt"
	"golang.org/x/sys/windows"
	"golang.org/x/term"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

func demoArchive() ([]byte, error) {
	var b bytes.Buffer
	z := gzip.NewWriter(&b)
	t := tar.NewWriter(z)
	text := []byte("Offline demonstration only. No device data.")
	if err := t.WriteHeader(&tar.Header{Name: "README-demo.txt", Mode: 0600, Size: int64(len(text))}); err != nil {
		return nil, err
	}
	t.Write(text)
	t.Close()
	z.Close()
	return b.Bytes(), nil
}
func recoverArchive(p string) error {
	if !strings.HasSuffix(p, ".f50") {
		return fmt.Errorf("请将 .f50 文件拖到程序上")
	}
	in, e := os.Open(p)
	if e != nil {
		return e
	}
	defer in.Close()
	b, e := io.ReadAll(io.LimitReader(in, 17<<20))
	if e != nil {
		return e
	}
	fmt.Print("输入独立备份密码（不回显） ")
	pw, e := term.ReadPassword(int(os.Stdin.Fd()))
	if e != nil {
		return e
	}
	raw, e := seal(b, string(pw), true)
	if e != nil {
		return fmt.Errorf("密码不正确或文件损坏")
	}
	name := p + ".tar.gz"
	f, e := os.OpenFile(name, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if e != nil {
		return e
	}
	_, e = f.Write(raw)
	ce := f.Close()
	if e != nil || ce != nil {
		os.Remove(name)
		return fmt.Errorf("保存失败")
	}
	fmt.Println("\n已解密到", name, "。该文件可能含有敏感配置，请妥善保管。")
	return nil
}
func main() {
	if len(os.Args) > 1 {
		if e := recoverArchive(os.Args[1]); e != nil {
			fmt.Println(e)
		}
		fmt.Println("按回车退出")
		bufio.NewReader(os.Stdin).ReadString('\n')
		return
	}
	exe, e := os.Executable()
	must(e)
	dir := filepath.Join(filepath.Dir(exe), "体验文件")
	must(os.MkdirAll(dir, 0700))
	d, e := windows.UTF16PtrFromString(dir)
	must(e)
	info := func() (diskInfo, error) {
		var total, free uint64
		e := windows.GetDiskFreeSpaceEx(d, &free, &total, nil)
		return diskInfo{total, free, "电脑体验目录"}, e
	}
	s, e := newServer(dir, info, nonce())
	must(e)
	s.backup = demoArchive
	listener, e := net.Listen("tcp4", "127.0.0.1:0")
	must(e)
	s.host = listener.Addr().String()
	_, s.subnet, _ = net.ParseCIDR("127.0.0.1/32")
	target := "http://" + s.host + "/"
	s.demo = true
	fmt.Println("F50 Link 本机体验 · 仅此电脑可访问，关闭窗口即停。\n", target, "\n文件保留在", dir, "\n备份内容为演示数据，离线下载会使用电脑的真实网络。")
	if os.Getenv("F50_TEST_NO_BROWSER") != "1" {
		_ = exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", target).Start()
	}
	srv := http.Server{Handler: s, ReadHeaderTimeout: 8 * time.Second, IdleTimeout: 60 * time.Second}
	must(srv.Serve(listener))
}
