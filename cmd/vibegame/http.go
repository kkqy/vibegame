package main

import (
	"encoding/json"
	"errors"
	"html/template"
	"io/fs"
	"log"
	"mime"
	"net/http"
	"net/url"
	"path"
	"strconv"
	"strings"

	"github.com/kkqy/vibegame/internal/account"
	"github.com/kkqy/vibegame/internal/realtime"
)

type application struct {
	users  *account.Store
	games  map[string]*realtime.Hub
	secure bool
}

func reply(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(value)
}
func problem(w http.ResponseWriter, err error) {
	status := http.StatusBadRequest
	switch {
	case errors.Is(err, account.ErrTaken):
		status = http.StatusConflict
	case errors.Is(err, account.ErrLogin):
		status = http.StatusUnauthorized
	case errors.Is(err, account.ErrName), errors.Is(err, account.ErrPassword):
	default:
		log.Print(err)
		status = http.StatusInternalServerError
		err = errors.New("暂时无法处理，请稍后再试")
	}
	reply(w, status, map[string]string{"error": err.Error()})
}

func token(r *http.Request) string {
	cookie, err := r.Cookie("vibe")
	if err != nil {
		return ""
	}
	return cookie.Value
}

func (a *application) changeSession(w http.ResponseWriter, r *http.Request) {
	previous := token(r)
	cookie := http.Cookie{Name: "vibe", Path: "/", HttpOnly: true, Secure: a.secure, SameSite: http.SameSiteLaxMode, MaxAge: -1}
	var user *account.User
	if r.URL.Path == "/api/logout" {
		if err := a.users.Logout(previous); err != nil {
			problem(w, err)
			return
		}
	} else {
		var body struct{ Name, Password string }
		if json.NewDecoder(r.Body).Decode(&body) != nil {
			reply(w, http.StatusBadRequest, map[string]string{"error": "请填写昵称和密码"})
			return
		}
		s, err := a.users.Login(body.Name, body.Password, r.URL.Path == "/api/register", previous)
		if err != nil {
			problem(w, err)
			return
		}
		cookie.Value, cookie.Expires, cookie.MaxAge = s.Token, s.Expires, int(account.Lifetime.Seconds())
		user = &s.User
	}
	if previous != "" {
		for _, hub := range a.games {
			hub.SignOut(previous)
		}
	}
	http.SetCookie(w, &cookie)
	reply(w, http.StatusOK, user)
}

func (a *application) routes(files fs.FS) (http.Handler, error) {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		reply(w, http.StatusOK, map[string]bool{"ok": true})
	})
	for _, p := range []string{"register", "login", "logout"} {
		mux.HandleFunc("POST /api/"+p, a.changeSession)
	}
	mux.HandleFunc("GET /api/me", func(w http.ResponseWriter, r *http.Request) {
		s, err := a.users.Current(token(r))
		if err != nil {
			problem(w, err)
			return
		}
		if s == nil {
			reply(w, http.StatusOK, nil)
			return
		}
		reply(w, http.StatusOK, s.User)
	})
	protected := func(pattern string, fn func(http.ResponseWriter, *http.Request, *account.Session)) {
		mux.HandleFunc(pattern, func(w http.ResponseWriter, r *http.Request) {
			s, err := a.users.Current(token(r))
			if err != nil {
				problem(w, err)
				return
			}
			if s == nil {
				reply(w, http.StatusUnauthorized, map[string]string{"error": "请先登录"})
				return
			}
			fn(w, r, s)
		})
	}
	protected("GET /api/bman/ranking", func(w http.ResponseWriter, r *http.Request, _ *account.Session) {
		ranks, err := a.users.Ranking(r.URL.Query().Get("mode"))
		if err != nil {
			problem(w, err)
			return
		}
		reply(w, http.StatusOK, ranks)
	})
	protected("GET /api/rich/history", func(w http.ResponseWriter, _ *http.Request, s *account.Session) {
		results, err := a.users.History(s.ID)
		if err != nil {
			problem(w, err)
			return
		}
		reply(w, http.StatusOK, results)
	})
	pages := []string{"/"}
	for name, hub := range a.games {
		protected("GET /ws/"+name, hub.Serve)
		pages = append(pages, "/"+name+"/")
	}
	for _, route := range pages {
		page, err := template.ParseFS(files, route[1:]+"index.html")
		if err != nil {
			return nil, err
		}
		mux.HandleFunc("GET "+route+"index.html", func(w http.ResponseWriter, r *http.Request) {
			dest := url.URL{Path: route, RawQuery: r.URL.RawQuery}
			http.Redirect(w, r, dest.String(), http.StatusMovedPermanently)
		})
		mux.HandleFunc("GET "+route+"{$}", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-store")
			s, err := a.users.Current(token(r))
			if err != nil {
				problem(w, err)
				return
			}
			var user *account.User
			if s != nil {
				user = &s.User
			} else if route != "/" {
				http.Redirect(w, r, "/?next="+url.QueryEscape(r.URL.RequestURI()), http.StatusSeeOther)
				return
			}
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			if err := page.Execute(w, user); err != nil {
				log.Print("渲染页面失败 ", err)
			}
		})
	}
	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(r.URL.Path, "/")
		info, err := fs.Stat(files, name)
		if err != nil || !info.Mode().IsRegular() || path.Ext(name) == ".html" {
			http.NotFound(w, r)
			return
		}
		if ext := path.Ext(name); ext == ".js" || ext == ".css" {
			w.Header().Add("Vary", "Accept-Encoding")
			if acceptsGzip(r.Header.Get("Accept-Encoding")) {
				if _, err := fs.Stat(files, name+".gz"); err == nil {
					w.Header().Set("Content-Type", mime.TypeByExtension(ext))
					w.Header().Set("Content-Encoding", "gzip")
					name += ".gz"
				}
			}
		}
		http.ServeFileFS(w, r, files, name)
	})
	return http.NewCrossOriginProtection().Handler(mux), nil
}

func acceptsGzip(header string) bool {
	for item := range strings.SplitSeq(header, ",") {
		coding, params, err := mime.ParseMediaType(item)
		if err == nil && coding == "gzip" {
			if params["q"] == "" {
				return true
			}
			quality, _ := strconv.ParseFloat(params["q"], 64)
			return quality > 0
		}
	}
	return false
}
