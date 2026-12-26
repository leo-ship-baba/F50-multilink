package main

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"golang.org/x/net/webdav"
	"io"
	"log"
	"math/big"
	"mime"
	"net"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

//go:embed web/*
var ui embed.FS

type diskInfo struct {
	Total, Free uint64
	Format      string
}
type server struct {
	root      *os.Root
	files     *os.Root
	secret    string
	demo      bool
	host      string
	subnet    *net.IPNet
	dav       *webdav.Handler
	mu        sync.Mutex
	editing   sync.Mutex
	sessions  map[string]time.Time
	jobs      []*job
	busy      chan struct{}
	info      func() (diskInfo, error)
	backup    func() ([]byte, error)
	transport http.RoundTripper
}

func nonce() string {
	b := make([]byte, 24)
	rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}
func must(e error) {
	if e != nil {
		log.Fatal(e)
	}
}
func createTLS(dir string, ip net.IP) (tls.Certificate, string, error) {
	cert, key := filepath.Join(dir, "device.pem"), filepath.Join(dir, "device.key")
	if _, e := os.Stat(cert); errors.Is(e, os.ErrNotExist) {
		priv, e := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if e != nil {
			return tls.Certificate{}, "", e
		}
		sn, e := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 125))
		if e != nil {
			return tls.Certificate{}, "", e
		}
		now := time.Now()
		t := &x509.Certificate{SerialNumber: sn, Subject: pkix.Name{CommonName: "F50 Link Storage"}, IPAddresses: []net.IP{ip}, NotBefore: now.Add(-24 * time.Hour), NotAfter: now.AddDate(1, 0, 0), KeyUsage: x509.KeyUsageDigitalSignature, ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}}
		raw, e := x509.CreateCertificate(rand.Reader, t, t, &priv.PublicKey, priv)
		if e != nil {
			return tls.Certificate{}, "", e
		}
		pk, e := x509.MarshalECPrivateKey(priv)
		if e != nil {
			return tls.Certificate{}, "", e
		}
		if e = os.WriteFile(key, pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: pk}), 0600); e != nil {
			return tls.Certificate{}, "", e
		}
		if e = os.WriteFile(cert, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: raw}), 0600); e != nil {
			return tls.Certificate{}, "", e
		}
	}
	pair, e := tls.LoadX509KeyPair(cert, key)
	if e != nil {
		return pair, "", e
	}
	if e = pair.Leaf.VerifyHostname(ip.String()); e != nil {
		return pair, "", e
	}
	h := sha256.Sum256(pair.Certificate[0])
	return pair, hex.EncodeToString(h[:]), nil
}
func newServer(mount string, info func() (diskInfo, error), secret string) (*server, error) {
	m, e := os.OpenRoot(mount)
	if e != nil {
		return nil, e
	}
	defer m.Close()
	if _, e = info(); e != nil {
		return nil, e
	}
	for _, d := range []string{"F50Link", "F50Link/files", "F50Link/files/影视", "F50Link/files/离线下载", "F50Link/backups", "F50Link/tmp"} {
		if e = m.Mkdir(d, 0700); e != nil && !os.IsExist(e) {
			return nil, e
		}
		st, e := m.Lstat(d)
		if e != nil || !st.IsDir() {
			return nil, errors.New("存储目录无效")
		}
	}
	root, e := m.OpenRoot("F50Link")
	if e != nil {
		return nil, e
	}
	files, e := root.OpenRoot("files")
	if e != nil {
		root.Close()
		return nil, e
	}
	s := &server{root: root, files: files, secret: secret, info: info, sessions: make(map[string]time.Time), busy: make(chan struct{}, 1)}
	s.dav = &webdav.Handler{Prefix: "/dav", FileSystem: davFS{files}, LockSystem: webdav.NewMemLS()}
	return s, nil
}
func respond(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(v)
}
func fail(w http.ResponseWriter, n int, msg string) { http.Error(w, msg, n) }
func (s *server) valid(key string) bool {
	return len(s.secret) > 0 && subtle.ConstantTimeCompare([]byte(s.secret), []byte(key)) == 1
}
func (s *server) allowed(r *http.Request) bool {
	c, err := r.Cookie("f50sid")
	if err != nil {
		return false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return time.Now().Before(s.sessions[c.Value])
}
func (s *server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("Cache-Control", "no-store")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'")
	addr, _, _ := net.SplitHostPort(r.RemoteAddr)
	if s.host != "" && (r.Host != s.host || !s.subnet.Contains(net.ParseIP(addr))) {
		fail(w, 403, "仅允许本地网络访问")
		return
	}
	scheme := "https://"
	if s.demo {
		scheme = "http://"
	}
	if org := r.Header.Get("Origin"); org != "" && org != scheme+r.Host {
		fail(w, 403, "来源不匹配")
		return
	}
	p := r.URL.Path
	if r.Method == "GET" && (p == "/" || p == "/app.js" || p == "/player.js" || p == "/style.css") {
		if p == "/" {
			p = "/index.html"
		}
		b, e := ui.ReadFile("web" + p)
		if e != nil {
			fail(w, 404, "未找到")
			return
		}
		h.Set("Content-Type", map[string]string{".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8"}[path.Ext(p)])
		w.Write(b)
		return
	}
	if p == "/dav" || strings.HasPrefix(p, "/dav/") {
		user, key, _ := r.BasicAuth()
		if user != "f50" || !s.valid(key) {
			h.Set("WWW-Authenticate", "Basic realm=\"F50 Link\"")
			fail(w, 401, "请登录")
			return
		}
		if r.Header.Get("Origin") != "" || r.Header.Get("Sec-Fetch-Site") == "cross-site" {
			fail(w, 403, "仅允许文件客户端")
			return
		}
		if _, e := s.info(); e != nil {
			fail(w, 503, "存储卡离线")
			return
		}
		s.webdav(w, r)
		return
	}
	if r.Method == "POST" && r.Header.Get("X-F50") != "1" {
		fail(w, 403, "请求无效")
		return
	}
	if p == "/login" && r.Method == "POST" {
		key, _ := io.ReadAll(http.MaxBytesReader(w, r.Body, 256))
		if !s.valid(string(key)) {
			fail(w, 401, "访问码不正确")
			return
		}
		token := nonce()
		s.mu.Lock()
		for k, exp := range s.sessions {
			if time.Now().After(exp) {
				delete(s.sessions, k)
			}
		}
		if len(s.sessions) >= 64 {
			for k := range s.sessions {
				delete(s.sessions, k)
				break
			}
		}
		s.sessions[token] = time.Now().Add(12 * time.Hour)
		s.mu.Unlock()
		http.SetCookie(w, &http.Cookie{Name: "f50sid", Value: token, Secure: true, HttpOnly: true, Path: "/", SameSite: http.SameSiteStrictMode})
		respond(w, true)
		return
	}
	if !s.demo && !s.allowed(r) {
		fail(w, 401, "请重新登录")
		return
	}
	if p == "/logout" && r.Method == "POST" {
		c, _ := r.Cookie("f50sid")
		s.mu.Lock()
		delete(s.sessions, c.Value)
		s.mu.Unlock()
		respond(w, true)
		return
	}
	disk, e := s.info()
	if e != nil {
		fail(w, 503, "存储卡未挂载，操作已停止")
		return
	}
	name := r.URL.Query().Get("path")
	if name == "" {
		name = "."
	}
	if !safe(name) {
		fail(w, 400, "文件名或路径无效")
		return
	}
	switch r.Method + " " + p {
	case "GET /list":
		items, e := list(s.files, name)
		if e != nil {
			fail(w, 404, "目录无法读取")
			return
		}
		respond(w, map[string]any{"disk": disk, "items": items})
	case "GET /media":
		var items []item
		scan(s.files, ".", &items, 0)
		respond(w, items)
	case "GET /file":
		serveFile(s.files, w, r, name, r.URL.Query().Get("play") == "1")
	case "POST /mkdir":
		if s.files.Mkdir(name, 0700) != nil {
			fail(w, 409, "无法创建，检查名称是否重复")
			return
		}
		respond(w, true)
	case "POST /upload":
		if e := s.save(r.Body, name, r.ContentLength); e != nil {
			fail(w, 409, e.Error())
			return
		}
		respond(w, true)
	case "POST /remove":
		if name == "." || name == "影视" || name == "离线下载" || s.files.Remove(name) != nil {
			fail(w, 409, "仅支持删除文件和空文件夹")
			return
		}
		respond(w, true)
	case "GET /jobs", "POST /jobs", "POST /cancel":
		s.downloads(w, r)
	case "GET /backups", "POST /backup", "POST /export", "GET /encrypted":
		s.archives(w, r, name)
	default:
		fail(w, 404, "不存在")
	}
}
func safe(n string) bool {
	if n == "." {
		return true
	}
	if n == "" || len(n) > 2048 || strings.ContainsAny(n, "\\:*?\"<>|\r\n\x00") {
		return false
	}
	for _, x := range strings.Split(n, "/") {
		if strings.HasPrefix(x, ".") || strings.TrimSpace(x) == "" || len(x) > 245 || strings.TrimSpace(x) != x {
			return false
		}
	}
	return true
}

type item struct {
	Name string
	Size int64
	Dir  bool
	Time int64
}

func list(root *os.Root, n string) ([]item, error) {
	f, e := root.Open(n)
	if e != nil {
		return nil, e
	}
	defer f.Close()
	files, e := f.ReadDir(-1)
	if e != nil {
		return nil, e
	}
	items := []item{}
	for _, d := range files {
		if !safe(d.Name()) || d.Type()&os.ModeSymlink != 0 {
			continue
		}
		st, err := d.Info()
		if err == nil && (st.IsDir() || st.Mode().IsRegular()) {
			items = append(items, item{st.Name(), st.Size(), st.IsDir(), st.ModTime().Unix()})
		}
	}
	return items, nil
}

var video = map[string]string{".mp4": "video/mp4", ".webm": "video/webm", ".m4v": "video/mp4", ".mov": "video/quicktime", ".mkv": "video/x-matroska", ".avi": "video/x-msvideo", ".ts": "video/mp2t"}

func scan(root *os.Root, n string, out *[]item, depth int) {
	if depth > 10 || len(*out) >= 1000 {
		return
	}
	files, _ := list(root, n)
	for _, f := range files {
		if len(*out) >= 1000 {
			return
		}
		f.Name = path.Join(n, f.Name)
		if f.Dir {
			scan(root, f.Name, out, depth+1)
		} else if video[strings.ToLower(path.Ext(f.Name))] != "" {
			*out = append(*out, f)
		}
	}
}
func serveFile(root *os.Root, w http.ResponseWriter, r *http.Request, n string, play bool) {
	f, e := root.Open(n)
	if e != nil {
		fail(w, 404, "找不到文件")
		return
	}
	defer f.Close()
	st, e := f.Stat()
	if e != nil || !st.Mode().IsRegular() {
		fail(w, 404, "文件不可用")
		return
	}
	typ := video[strings.ToLower(path.Ext(n))]
	if play && typ != "" {
		w.Header().Set("Content-Type", typ)
	} else {
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": path.Base(n)}))
	}
	http.ServeContent(w, r, n, st.ModTime(), f)
}
func (s *server) save(reader io.Reader, name string, length int64) error {
	if name == "." || !safe(name) {
		return errors.New("文件名无效")
	}
	if !s.editing.TryLock() {
		return errors.New("已有文件在写入，请稍后重试")
	}
	defer s.editing.Unlock()
	if _, e := s.files.Lstat(name); !errors.Is(e, os.ErrNotExist) {
		return errors.New("文件已存在，请换名")
	}
	info, e := s.info()
	if e != nil || info.Free <= 256<<20 {
		return errors.New("空间不足或存储卡离线")
	}
	limit := int64(info.Free) - (256 << 20)
	if length > limit {
		return errors.New("剩余空间不足")
	}
	tmp := "tmp/" + nonce()
	f, e := s.root.OpenFile(tmp, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if e != nil {
		return errors.New("无法写入存储卡")
	}
	defer s.root.Remove(tmp)
	n, e := io.Copy(f, io.LimitReader(reader, limit+1))
	if e == nil {
		e = f.Sync()
	}
	ce := f.Close()
	if e != nil || ce != nil || n > limit || length >= 0 && n != length {
		return errors.New("传输未完成，检查网络和空间")
	}
	if _, e = s.files.Lstat(name); !errors.Is(e, os.ErrNotExist) || s.root.Rename(tmp, "files/"+name) != nil {
		return errors.New("无法保存，请检查文件夹")
	}
	return nil
}

// WebDAV deliberately excludes backup archives, symlinks outside the root, and recursive deletes.
type davFS struct{ r *os.Root }

func (d davFS) Mkdir(context.Context, string, os.FileMode) error { return os.ErrPermission }
func (d davFS) Rename(context.Context, string, string) error     { return os.ErrPermission }
func (d davFS) RemoveAll(context.Context, string) error          { return os.ErrPermission }
func davname(n string) string                                    { return strings.Trim(path.Clean("/"+n), "/") }
func (d davFS) OpenFile(_ context.Context, n string, flag int, _ os.FileMode) (webdav.File, error) {
	n = davname(n)
	if n == "" {
		n = "."
	}
	if flag != os.O_RDONLY || !safe(n) {
		return nil, os.ErrPermission
	}
	return d.r.Open(n)
}
func (d davFS) Stat(_ context.Context, n string) (os.FileInfo, error) {
	n = davname(n)
	if n == "" {
		n = "."
	}
	if !safe(n) {
		return nil, os.ErrPermission
	}
	return d.r.Stat(n)
}
func (s *server) webdav(w http.ResponseWriter, r *http.Request) {
	n := davname(strings.TrimPrefix(r.URL.Path, "/dav"))
	if n == "" {
		n = "."
	}
	if !safe(n) {
		fail(w, 400, "无效路径")
		return
	}
	switch r.Method {
	case "OPTIONS":
		w.Header().Set("DAV", "1")
		w.Header().Set("Allow", "OPTIONS, PROPFIND, GET, HEAD, PUT, MKCOL")
		w.WriteHeader(200)
	case "PROPFIND":
		if r.Header.Get("Depth") != "0" {
			r.Header.Set("Depth", "1")
		}
		r.Body = http.MaxBytesReader(w, r.Body, 16384)
		s.dav.ServeHTTP(w, r)
	case "GET", "HEAD":
		serveFile(s.files, w, r, n, false)
	case "PUT":
		if e := s.save(r.Body, n, r.ContentLength); e != nil {
			fail(w, 409, e.Error())
			return
		}
		w.WriteHeader(201)
	case "MKCOL":
		if s.files.Mkdir(n, 0700) != nil {
			fail(w, 409, "创建失败")
			return
		}
		w.WriteHeader(201)
	default:
		fail(w, 405, "请使用网页管理文件")
	}
}
func run(mount, dir, ip string, info func() (diskInfo, error), backup func() ([]byte, error)) {
	address := net.ParseIP(ip)
	if address == nil || address.To4() == nil || !address.IsPrivate() {
		log.Fatal("需要局域网 IPv4 地址")
	}
	var subnet *net.IPNet
	addrs, e := net.InterfaceAddrs()
	must(e)
	for _, a := range addrs {
		if n, ok := a.(*net.IPNet); ok && n.IP.Equal(address) {
			subnet = n
			break
		}
	}
	if subnet == nil {
		log.Fatal("地址未绑定到本机")
	}
	must(os.MkdirAll(dir, 0700))
	file := filepath.Join(dir, "access")
	if _, e = os.Stat(file); os.IsNotExist(e) {
		must(os.WriteFile(file, []byte(nonce()+"\n"), 0600))
	}
	b, e := os.ReadFile(file)
	must(e)
	key := strings.TrimSpace(string(b))
	if len(key) < 24 {
		log.Fatal("请检查存储访问码")
	}
	cert, fp, e := createTLS(dir, address)
	must(e)
	s, e := newServer(mount, info, key)
	must(e)
	s.host = ip + ":8787"
	s.subnet = subnet
	s.backup = backup
	fmt.Printf("https://%s/  SHA256 %s\n", s.host, fp)
	httpServer := &http.Server{Addr: s.host, Handler: s, ReadHeaderTimeout: 8 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 32 << 10, TLSConfig: &tls.Config{MinVersion: tls.VersionTLS12, Certificates: []tls.Certificate{cert}}}
	must(httpServer.ListenAndServeTLS("", ""))
}
