// Package account 管理各游戏共用的用户和会话。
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

	_ "github.com/jackc/pgx/v5/stdlib"
	"golang.org/x/crypto/scrypt"
)

const Lifetime = 30 * 24 * time.Hour

type Store struct {
	db *sql.DB
}

type User struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

type Session struct {
	User
	Token   string
	Expires time.Time
}

func Open(databaseURL string) (*Store, error) {
	db, err := sql.Open("pgx", databaseURL)
	if err != nil {
		return nil, err
	}
	_, err = db.Exec(`
		CREATE TABLE IF NOT EXISTS users (
			id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name TEXT NOT NULL,
			salt BYTEA NOT NULL, hash BYTEA NOT NULL
		);
		CREATE UNIQUE INDEX IF NOT EXISTS users_name ON users (lower(name));
		CREATE TABLE IF NOT EXISTS sessions (
			token TEXT PRIMARY KEY, uid INTEGER NOT NULL REFERENCES users(id), expires BIGINT NOT NULL
		);
	`)
	if err != nil {
		db.Close()
		return nil, err
	}
	return &Store{db}, nil
}

func (s *Store) DB() *sql.DB  { return s.db }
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
		err := s.db.QueryRow("SELECT id,salt,hash FROM users WHERE lower(name)=lower($1)", name).Scan(&uid, &salt, &hash)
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
		err = tx.QueryRow("INSERT INTO users(name,salt,hash) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id", name, salt, key).Scan(&uid)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrTaken
		}
		if err != nil {
			return nil, err
		}
	}
	token := rand.Text()
	now := time.Now()
	_, err = tx.Exec("DELETE FROM sessions WHERE token=$1 OR expires<=$2", previous, now.Unix())
	if err != nil {
		return nil, err
	}
	_, err = tx.Exec("INSERT INTO sessions VALUES($1,$2,$3)", token, uid, now.Add(Lifetime).Unix())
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
	err := s.db.QueryRow(`SELECT u.id,u.name,s.expires FROM sessions s JOIN users u ON s.uid=u.id
		WHERE s.token=$1 AND s.expires>$2`, token, time.Now().Unix()).Scan(&result.ID, &result.Name, &expires)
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
	_, err := s.db.Exec("DELETE FROM sessions WHERE token=$1", token)
	return err
}
