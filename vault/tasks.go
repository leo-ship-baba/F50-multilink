package main

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path"
	"strings"
	"sync/atomic"
	"time"
)

type job struct {
	ID, Name, State string
	Total           int64
	bytes           atomic.Int64
	cancel          context.CancelFunc
}
type progress struct {
	io.Reader
	j *job
}

func (p progress) Read(b []byte) (int, error) {
	n, e := p.Reader.Read(b)
	p.j.bytes.Add(int64(n))
	return n, e
}
func publicIP(ip net.IP) bool {
	v := ip.To4()
	if v == nil || !ip.IsGlobalUnicast() || ip.IsPrivate() {
		return false
	}
	return v[0] != 0 && v[0] < 224 && !(v[0] == 100 && v[1] >= 64 && v[1] < 128) && !(v[0] == 198 && (v[1] == 18 || v[1] == 19)) && !(v[0] == 192 && v[1] == 0 && v[2] == 0)
}
func directDownload(ctx context.Context, network, addr string) (net.Conn, error) {
	host, port, err := net.SplitHostPort(addr)
	if err != nil || port != "443" && port != "80" {
		return nil, errors.New("仅支持常规 HTTP/HTTPS 端口")
	}
	ips, e := net.DefaultResolver.LookupIP(ctx, "ip4", host)
	if e != nil {
		return nil, e
	}
	var d = net.Dialer{Timeout: 12 * time.Second}
	for _, ip := range ips {
		if !publicIP(ip) {
			continue
		}
		c, e := d.DialContext(ctx, "tcp4", net.JoinHostPort(ip.String(), port))
		if e == nil {
			return c, nil
		}
	}
	return nil, errors.New("无法连接公网地址")
}
func validURL(u *url.URL) bool {
	if u == nil || u.User != nil || u.Hostname() == "" || u.Scheme != "https" && u.Scheme != "http" {
		return false
	}
	if ip := net.ParseIP(u.Hostname()); ip != nil && !publicIP(ip) {
		return false
	}
	return u.Port() == "" || u.Port() == "443" || u.Port() == "80"
}
func (s *server) downloads(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if r.Method == "GET" {
		items := []map[string]any{}
		for _, j := range s.jobs {
			items = append(items, map[string]any{"id": j.ID, "name": j.Name, "size": j.bytes.Load(), "total": j.Total, "state": j.State})
		}
		respond(w, items)
		return
	}
	if r.URL.Path == "/cancel" {
		for _, j := range s.jobs {
			if j.ID == r.URL.Query().Get("id") {
				j.cancel()
				respond(w, true)
				return
			}
		}
		fail(w, 404, "没有此任务")
		return
	}
	var arg struct{ URL, Name string }
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&arg) != nil {
		fail(w, 400, "参数无效")
		return
	}
	u, e := url.Parse(arg.URL)
	if e != nil || !validURL(u) {
		fail(w, 400, "请输入公网 HTTP 或 HTTPS 文件直链")
		return
	}
	name := strings.TrimSpace(arg.Name)
	if name == "" {
		name = path.Base(u.Path)
	}
	if name == "." || !safe(name) || strings.Contains(name, "/") {
		fail(w, 400, "请指定合法文件名")
		return
	}
	select {
	case s.busy <- struct{}{}:
	default:
		fail(w, 409, "已有下载任务，请稍后再试")
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Hour)
	j := &job{ID: nonce(), Name: name, State: "正在连接", cancel: cancel}
	s.jobs = append([]*job{j}, s.jobs...)
	if len(s.jobs) > 20 {
		s.jobs = s.jobs[:20]
	}
	go func() {
		defer cancel()
		defer func() { <-s.busy }()
		transport := s.transport
		if transport == nil {
			transport = &http.Transport{DialContext: directDownload, DisableKeepAlives: true, TLSHandshakeTimeout: 15 * time.Second, ResponseHeaderTimeout: 25 * time.Second}
		}
		cl := http.Client{Transport: transport,
			CheckRedirect: func(req *http.Request, via []*http.Request) error {
				if len(via) > 5 || !validURL(req.URL) || via[0].URL.Scheme == "https" && req.URL.Scheme != "https" {
					return errors.New("无效跳转")
				}
				return nil
			}}
		req, e := http.NewRequestWithContext(ctx, "GET", arg.URL, nil)
		status := "无法下载，请检查直链和网络"
		if e == nil {
			if res, err := cl.Do(req); err == nil {
				defer res.Body.Close()
				if res.StatusCode == 200 {
					s.mu.Lock()
					j.State = "下载中"
					j.Total = res.ContentLength
					s.mu.Unlock()
					if err = s.save(progress{res.Body, j}, "离线下载/"+name, res.ContentLength); err == nil {
						status = "已完成"
					} else {
						status = err.Error()
					}
				} else {
					status = fmt.Sprintf("下载失败 · HTTP %d", res.StatusCode)
				}
			}
		}
		if ctx.Err() != nil && status != "已完成" {
			status = "已取消或超时"
		}
		s.mu.Lock()
		j.State = status
		s.mu.Unlock()
	}()
	respond(w, true)
}

const magic = "F50BACKUP1"

func seal(data []byte, password string, decrypt bool) ([]byte, error) {
	salt := make([]byte, 16)
	if decrypt {
		if len(data) < len(magic)+16 || string(data[:len(magic)]) != magic {
			return nil, errors.New("备份文件无效")
		}
		salt = data[len(magic) : len(magic)+16]
		data = data[len(magic)+16:]
	} else {
		rand.Read(salt)
	}
	key, err := pbkdf2.Key(sha256.New, password, salt, 600000, 32)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	g, err := cipher.NewGCMWithRandomNonce(block)
	if err != nil {
		return nil, err
	}
	if decrypt {
		return g.Open(nil, nil, data, []byte(magic))
	}
	return g.Seal(append([]byte(magic), salt...), nil, data, []byte(magic)), nil
}

var backupLock = make(chan struct{}, 1)

func (s *server) archives(w http.ResponseWriter, r *http.Request, n string) {
	folder, e := s.root.OpenRoot("backups")
	if e != nil {
		fail(w, 503, "备份目录不可用")
		return
	}
	defer folder.Close()
	if r.URL.Path == "/backups" {
		items, e := list(folder, ".")
		if e != nil {
			fail(w, 500, "读取失败")
			return
		}
		respond(w, items)
		return
	}
	if r.URL.Path != "/backup" && (!strings.HasSuffix(n, ".f50") || strings.Contains(n, "/")) {
		fail(w, 400, "请选择备份")
		return
	}
	if r.URL.Path == "/encrypted" {
		serveFile(folder, w, r, n, false)
		return
	}
	select {
	case backupLock <- struct{}{}:
		defer func() { <-backupLock }()
	default:
		fail(w, 409, "请等待上一项备份操作完成")
		return
	}
	pass, e := io.ReadAll(http.MaxBytesReader(w, r.Body, 256))
	if e != nil || len([]rune(string(pass))) < 10 {
		fail(w, 400, "请使用至少 10 位独立备份密码")
		return
	}
	if r.URL.Path == "/backup" {
		if s.backup == nil {
			fail(w, 503, "备份功能不可用")
			return
		}
		raw, e := s.backup()
		if e != nil || len(raw) < 2 || raw[0] != 31 || raw[1] != 139 {
			fail(w, 500, "未能生成系统配置包")
			return
		}
		data, e := seal(raw, string(pass), false)
		if e != nil {
			fail(w, 500, "加密失败")
			return
		}
		name := "OpenWrt-" + time.Now().Format("20060102-150405") + "-" + nonce()[:5] + ".f50"
		f, e := folder.OpenFile(name, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0600)
		if e != nil {
			fail(w, 500, "不能保存备份")
			return
		}
		_, e = f.Write(data)
		if e == nil {
			e = f.Sync()
		}
		ce := f.Close()
		if e != nil || ce != nil {
			folder.Remove(name)
			fail(w, 500, "备份写入失败")
			return
		}
		respond(w, true)
		return
	}
	f, e := folder.Open(n)
	if e != nil {
		fail(w, 404, "找不到备份")
		return
	}
	defer f.Close()
	data, e := io.ReadAll(io.LimitReader(f, 17<<20))
	if e != nil {
		fail(w, 500, "读取失败")
		return
	}
	raw, e := seal(data, string(pass), true)
	if e != nil {
		fail(w, 400, "密码错误或文件不完整")
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", "attachment; filename=config.tar.gz")
	w.Write(raw)
}
