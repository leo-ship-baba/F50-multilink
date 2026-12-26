package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"fmt"
	"golang.org/x/sys/unix"
	"io"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

func readText(p string) string { b, _ := os.ReadFile(p); return strings.TrimSpace(string(b)) }

var device = regexp.MustCompile("^/dev/(mmcblk[0-9]+)(p[0-9]+)?$")

func checkCard(mount string) (string, diskInfo, error) {
	var info diskInfo
	fail := errors.New("只接受已挂载的独立可写 SD 数据分区，不会写入系统盘")
	if !filepath.IsAbs(mount) || mount == "/" || filepath.Clean(mount) != mount {
		return "", info, fail
	}
	real, e := filepath.EvalSymlinks(mount)
	if e != nil || real != mount {
		return "", info, fail
	}
	var block, sys string
	for _, line := range strings.Split(readText("/proc/mounts"), "\n") {
		a := strings.Fields(line)
		if len(a) < 4 {
			continue
		}
		if a[1] == "/" || a[1] == "/overlay" || a[1] == "/rom" {
			sys += " " + a[0]
		}
		if strings.HasPrefix(a[1], mount+"/") {
			return "", info, fail
		}
		if a[1] != mount {
			continue
		}
		if !strings.Contains(","+a[3]+",", ",rw,") {
			return "", info, fail
		}
		block = a[0]
		info.Format = a[2]
	}
	match := device.FindStringSubmatch(block)
	if len(match) == 0 || strings.Contains(sys, "/dev/"+match[1]) || readText("/sys/block/"+match[1]+"/device/type") != "SD" {
		return "", info, fail
	}
	var st unix.Stat_t
	if unix.Stat(mount, &st) != nil || readText("/sys/class/block/"+filepath.Base(block)+"/dev") != fmt.Sprintf("%d:%d", unix.Major(uint64(st.Dev)), unix.Minor(uint64(st.Dev))) {
		return "", info, fail
	}
	var fs unix.Statfs_t
	if e = unix.Statfs(mount, &fs); e != nil {
		return "", info, e
	}
	info.Total = uint64(fs.Blocks) * uint64(fs.Bsize)
	info.Free = uint64(fs.Bavail) * uint64(fs.Bsize)
	return block, info, nil
}

func makeArchive() ([]byte, error) {
	dir, e := os.MkdirTemp("/tmp", "f50-backup-")
	if e != nil {
		return nil, e
	}
	defer os.Remove(dir)
	dest := dir + "/config.tar.gz"
	defer os.Remove(dest)
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	if e = exec.CommandContext(ctx, "/sbin/sysupgrade", "-b", dest).Run(); e != nil {
		return nil, e
	}
	st, e := os.Stat(dest)
	if e != nil || st.Size() > 16<<20 {
		return nil, errors.New("备份过大")
	}
	return os.ReadFile(dest)
}
func bench(mount, block string) error {
	mountfd, e := os.OpenRoot(mount)
	if e != nil {
		return e
	}
	defer mountfd.Close()
	if actual, info, e := checkCard(mount); e != nil || actual != block || info.Free < 512<<20 {
		return errors.New("挂载已变更或空闲空间不足 512 MiB")
	}
	n := ".f50-check-" + nonce()
	f, e := mountfd.OpenFile(n, os.O_RDWR|os.O_CREATE|os.O_EXCL, 0600)
	if e != nil {
		return e
	}
	defer mountfd.Remove(n)
	defer f.Close()
	buf := make([]byte, 1<<20)
	rand.Read(buf)
	sum := sha256.New()
	for i := 0; i < 128; i++ {
		sum.Write(buf)
	}
	t := time.Now()
	for i := 0; i < 128; i++ {
		if _, e = f.Write(buf); e != nil {
			return e
		}
	}
	if e = f.Sync(); e != nil {
		return e
	}
	write := 128 / time.Since(t).Seconds()
	if e = unix.Fadvise(int(f.Fd()), 0, 0, unix.FADV_DONTNEED); e != nil {
		return fmt.Errorf("写入 %.1f MiB/s，无法排除读缓存，%w", write, e)
	}
	if _, e = f.Seek(0, 0); e != nil {
		return e
	}
	stat := func() uint64 {
		in, _ := os.Open("/sys/class/block/" + filepath.Base(block) + "/stat")
		if in == nil {
			return 0
		}
		defer in.Close()
		var a, b, c uint64
		fmt.Fscan(in, &a, &b, &c)
		return c
	}
	before := stat()
	t = time.Now()
	for i := 0; i < 128; i++ {
		if _, e = io.ReadFull(f, buf); e != nil {
			return e
		}
	}
	read := 128 / time.Since(t).Seconds()
	after := stat()
	verify := sha256.New()
	if _, e = f.Seek(0, 0); e != nil {
		return e
	}
	if _, e = io.Copy(verify, f); e != nil {
		return e
	}
	if string(sum.Sum(nil)) != string(verify.Sum(nil)) {
		return errors.New("回读校验失败")
	}
	fmt.Printf("已写入并回读校验 128 MiB，顺序写入含同步 %.2f MiB/s\n", write)
	if after >= before+128*2048 {
		fmt.Printf("顺序读取 %.2f MiB/s\n", read)
	} else {
		fmt.Println("物理读取量不足，不能确认读取速度")
	}
	return nil
}
func main() {
	if len(os.Args) < 3 {
		log.Fatal("usage: f50vault check|bench|serve MOUNT [LAN_IP]")
	}
	mount := os.Args[2]
	block, disk, e := checkCard(mount)
	must(e)
	fmt.Printf("SD %s · %s · %.2f GiB / 可用 %.2f GiB\n", block, disk.Format, float64(disk.Total)/(1<<30), float64(disk.Free)/(1<<30))
	switch os.Args[1] {
	case "check":
		return
	case "bench":
		must(bench(mount, block))
	case "serve":
		if len(os.Args) != 4 {
			log.Fatal("需要指定 LAN IP")
		}
		var orig unix.Stat_t
		must(unix.Stat(mount, &orig))
		info := func() (diskInfo, error) {
			dev, d, e := checkCard(mount)
			var st unix.Stat_t
			if e != nil || dev != block || unix.Stat(mount, &st) != nil || st.Dev != orig.Dev || st.Ino != orig.Ino {
				return d, errors.New("挂载变更")
			}
			return d, nil
		}
		run(mount, "/etc/f50vault", os.Args[3], info, makeArchive)
	default:
		log.Fatal("仅支持 check / bench / serve")
	}
}
