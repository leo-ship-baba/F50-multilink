package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type mockTransport func(*http.Request) (*http.Response, error)

func (f mockTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func makeServer(t *testing.T) *server {
	s, e := newServer(t.TempDir(), func() (diskInfo, error) { return diskInfo{2 << 30, 1 << 30, "test"}, nil }, nonce())
	if e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() { s.files.Close(); s.root.Close() })
	return s
}
func TestInterface(t *testing.T) {
	s := makeServer(t)
	var cookie *http.Cookie
	call := func(m, p, body string, status int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(m, "https://router"+p, strings.NewReader(body))
		r.Header.Set("X-F50", "1")
		if cookie != nil {
			r.AddCookie(cookie)
		}
		if strings.HasPrefix(p, "/dav/") {
			r.SetBasicAuth("f50", s.secret)
		}
		if p == "/file?path=test.mp4" {
			r.Header.Set("Range", "bytes=2-4")
		}
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		if w.Code != status {
			t.Fatalf("%s %d: %.130s", p, w.Code, w.Body.String())
		}
		return w
	}
	call("GET", "/list", "", 401)
	call("POST", "/login", "wrong", 401)
	cookie = call("POST", "/login", s.secret, 200).Result().Cookies()[0]
	call("GET", "/list", "", 200)
	call("GET", "/file?path=../backups/x", "", 400)
	call("POST", "/upload?path=test.mp4", "ABCDEFG", 200)
	call("POST", "/upload?path=test.mp4", "1234", 409)
	if call("GET", "/file?path=test.mp4", "", 206).Body.String() != "CDE" {
		t.Fatal("range")
	}
	call("PROPFIND", "/dav/", "", 207)
	call("PUT", "/dav/write.txt", "contents", 201)
	if call("GET", "/dav/write.txt", "", 200).Body.String() != "contents" {
		t.Fatal("dav read")
	}
	call("DELETE", "/dav/write.txt", "", 405)
	call("GET", "/dav/../backups", "", 404)
	if s.save(strings.NewReader("x"), "bad", 10) == nil {
		t.Fatal("accepted truncated data")
	}
	if _, e := s.files.Stat("bad"); !errors.Is(e, os.ErrNotExist) {
		t.Fatal("incomplete visible file")
	}
	if x, _ := list(s.root, "tmp"); len(x) > 0 {
		t.Fatal("leftover files")
	}
	s.backup = func() ([]byte, error) { return []byte{31, 139, 7, 8, 9}, nil }
	pw := "test-backup-12345"
	call("POST", "/backup", pw, 200)
	var hist []item
	json.Unmarshal(call("GET", "/backups", "", 200).Body.Bytes(), &hist)
	if len(hist) != 1 {
		t.Fatal("backup list")
	}
	n := hist[0].Name
	call("GET", "/dav/"+n, "", 404)
	call("POST", "/export?path="+n, "test-backup-wrong", 400)
	plain := call("POST", "/export?path="+n, pw, 200).Body.Bytes()
	if !bytes.Equal(plain, []byte{31, 139, 7, 8, 9}) {
		t.Fatal("roundtrip")
	}
	encrypted := call("GET", "/encrypted?path="+n, "", 200).Body.Bytes()
	encrypted[len(encrypted)-1] ^= 3
	if _, err := seal(encrypted, pw, true); err == nil {
		t.Fatal("tamper accepted")
	}
	call("POST", "/logout", "", 200)
	call("GET", "/list", "", 401)
}
func TestStream(t *testing.T) {
	s := makeServer(t)
	f, e := os.CreateTemp(t.TempDir(), "stream")
	if e != nil {
		t.Fatal(e)
	}
	defer f.Close()
	const size = 64 << 20
	if e = f.Truncate(size); e != nil {
		t.Fatal(e)
	}
	if e = s.save(f, "big.bin", size); e != nil {
		t.Fatal(e)
	}
	if st, e := s.files.Stat("big.bin"); e != nil || st.Size() != size {
		t.Fatal("big file")
	}
}
func TestDownloads(t *testing.T) {
	s := makeServer(t)
	s.demo = true
	s.transport = mockTransport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path == "/wait" {
			<-r.Context().Done()
			return nil, r.Context().Err()
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader("12345")), ContentLength: 5}, nil
	})
	call := func(uri, body string, code int) {
		t.Helper()
		r := httptest.NewRequest("POST", uri, strings.NewReader(body))
		r.Header.Set("X-F50", "1")
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		if w.Code != code {
			t.Fatalf("response %s %d", uri, w.Code)
		}
	}
	call("/jobs", "{\"url\":\"http://127.0.0.1/a\"}", 400)
	call("/jobs", "{\"url\":\"https://files.example/file.txt\"}", 200)
	wait := func() {
		for i := 0; i < 100; i++ {
			if len(s.busy) == 0 {
				return
			}
			time.Sleep(20 * time.Millisecond)
		}
		t.Fatal("timeout")
	}
	wait()
	data, e := s.files.ReadFile(filepath.Join("离线下载", "file.txt"))
	if e != nil || string(data) != "12345" {
		t.Fatal("download", e)
	}
	call("/jobs", "{\"url\":\"https://files.example/wait\"}", 200)
	call("/cancel?id="+s.jobs[0].ID, "", 200)
	wait()
	if !strings.Contains(s.jobs[0].State, "取消") {
		t.Fatal("cancel")
	}
}
func TestTLS(t *testing.T) {
	dir := t.TempDir()
	_, a, e := createTLS(dir, []byte{192, 168, 77, 1})
	if e != nil {
		t.Fatal(e)
	}
	_, b, e := createTLS(dir, []byte{192, 168, 77, 1})
	if e != nil || a != b {
		t.Fatal("cert")
	}
}
