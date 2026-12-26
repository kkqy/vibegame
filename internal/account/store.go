// Package account 管理三款游戏共用的用户和会话。
package account

import (
	"crypto/rand"
	"crypto/subtle"
	"database/sql"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"golang.org/x/crypto/scrypt"
	_ "modernc.org/sqlite"
)

const Lifetime = 30 * 24 * time.Hour

type Store struct {
	db *sql.DB
}

type User struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
	Bman Stats  `json:"bman"`
	Rich Record `json:"rich"`
}

type Session struct {
	User
	Token   string
	Expires time.Time
}

func Open(path string) (*Store, error) {
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	_, err = db.Exec(`
		PRAGMA journal_mode=WAL;
		PRAGMA foreign_keys=ON;
		CREATE TABLE IF NOT EXISTS users (
			id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE,
			salt BLOB NOT NULL, hash BLOB NOT NULL
		);
		CREATE TABLE IF NOT EXISTS sessions (
			token TEXT PRIMARY KEY, uid INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
		);
		CREATE TABLE IF NOT EXISTS bman_stats (
			uid INTEGER PRIMARY KEY REFERENCES users(id), cleared INTEGER NOT NULL,
			endless INTEGER NOT NULL, wins INTEGER NOT NULL, games INTEGER NOT NULL, best INTEGER NOT NULL
		);
		CREATE TABLE IF NOT EXISTS rich_results (
			id INTEGER PRIMARY KEY, uid INTEGER NOT NULL REFERENCES users(id), hero INTEGER NOT NULL,
			map INTEGER NOT NULL, rounds INTEGER NOT NULL, place INTEGER NOT NULL, total INTEGER NOT NULL,
			wealth INTEGER NOT NULL, ended INTEGER NOT NULL
		);
		CREATE INDEX IF NOT EXISTS rich_recent ON rich_results(uid,id DESC);
	`)
	if err != nil {
		db.Close()
		return nil, err
	}
	return &Store{db}, nil
}

func (s *Store) Close() error { return s.db.Close() }

var (
	nickname    = regexp.MustCompile(`^[\p{L}\p{N}_-]{2,12}$`)
	ErrName     = errors.New("昵称需为 2～12 个汉字、字母、数字、下划线或短横线")
	ErrPassword = errors.New("密码需为 6～72 位")
	ErrTaken    = errors.New("这个昵称已有人使用")
	ErrLogin    = errors.New("昵称或密码不正确")
)

func (s *Store) Login(name, password string, register bool, previous string) (*Session, error) {
	name = strings.TrimSpace(name)
	if !nickname.MatchString(name) {
		return nil, ErrName
	}
	if n := utf8.RuneCountInString(password); n < 6 || n > 72 {
		return nil, ErrPassword
	}

	var uid int
	var salt, hash []byte
	if register {
		salt = make([]byte, 16)
		rand.Read(salt)
	} else {
		err := s.db.QueryRow("SELECT id,salt,hash FROM users WHERE name=?", name).Scan(&uid, &salt, &hash)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrLogin
		}
		if err != nil {
			return nil, err
		}
	}
	key, err := scrypt.Key([]byte(password), salt, 32768, 8, 3, 64)
	if err != nil {
		return nil, err
	}
	if !register && subtle.ConstantTimeCompare(key, hash) != 1 {
		return nil, ErrLogin
	}

	tx, err := s.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if register {
		err = tx.QueryRow("INSERT INTO users(name,salt,hash) VALUES(?,?,?) ON CONFLICT(name) DO NOTHING RETURNING id", name, salt, key).Scan(&uid)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrTaken
		}
		if err != nil {
			return nil, err
		}
	}
	token := rand.Text()
	now := time.Now()
	_, err = tx.Exec("DELETE FROM sessions WHERE token=? OR expires<=?", previous, now.Unix())
	if err != nil {
		return nil, err
	}
	_, err = tx.Exec("INSERT INTO sessions VALUES(?,?,?)", token, uid, now.Add(Lifetime).Unix())
	if err != nil {
		return nil, err
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	return s.Current(token)
}

func (s *Store) Current(token string) (*Session, error) {
	if token == "" {
		return nil, nil
	}
	var result Session
	var expires int64
	st := &result.Bman
	err := s.db.QueryRow(`SELECT u.id,u.name,s.expires,
		coalesce(b.cleared,0),coalesce(b.endless,0),coalesce(b.wins,0),coalesce(b.games,0),coalesce(b.best,0),
		(SELECT count(*) FROM rich_results WHERE uid=u.id),
		(SELECT count(*) FROM rich_results WHERE uid=u.id AND place=1)
		FROM sessions s JOIN users u ON s.uid=u.id LEFT JOIN bman_stats b ON u.id=b.uid
		WHERE s.token=? AND s.expires>?`, token, time.Now().Unix()).Scan(
		&result.ID, &result.Name, &expires, &st.Cleared, &st.Endless, &st.Wins, &st.Games, &st.Best, &result.Rich.Games, &result.Rich.Wins)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("读取会话失败: %w", err)
	}
	result.Token = token
	result.Expires = time.Unix(expires, 0)
	return &result, nil
}

func (s *Store) Logout(token string) error {
	_, err := s.db.Exec("DELETE FROM sessions WHERE token=?", token)
	return err
}
