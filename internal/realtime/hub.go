// Package realtime 将三款游戏的连接、断线和计时交给同一套 WebSocket 服务。
package realtime

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"log"
	"math/big"
	"net/http"
	"sync"
	"time"

	"github.com/coder/websocket"
	"github.com/kkqy/vibegame/internal/account"
)

type Game interface {
	Connect(*Client)
	Receive(*Client, []byte, bool)
	Disconnect(*Client)
	Tick(time.Time)
}

type Hub struct {
	mu      sync.Mutex
	game    Game
	clients map[int]*Client
}

type packet struct {
	kind websocket.MessageType
	data []byte
}

type Client struct {
	account.User
	token  string
	socket *websocket.Conn
	out    chan packet
}

func New(game Game) *Hub {
	return &Hub{game: game, clients: make(map[int]*Client)}
}

func JSON(value any) []byte {
	data, err := json.Marshal(value)
	if err != nil {
		log.Print("编码游戏消息失败 ", err)
	}
	return data
}

func (c *Client) Send(value any)    { c.Text(JSON(value)) }
func (c *Client) Text(data []byte)  { c.enqueue(packet{websocket.MessageText, data}) }
func (c *Client) Audio(data []byte) { c.enqueue(packet{websocket.MessageBinary, data}) }

func (c *Client) enqueue(p packet) {
	// 写网络交给每条连接自己的协程，慢连接不能阻塞其他房间的模拟。
	select {
	case c.out <- p:
	default:
		go c.socket.CloseNow()
	}
}

func (c *Client) write(ctx context.Context) {
	heartbeat := time.Tick(10 * time.Second)
	for {
		select {
		case <-ctx.Done():
			return
		case p := <-c.out:
			if err := c.socket.Write(ctx, p.kind, p.data); err != nil {
				return
			}
		case <-heartbeat:
			wait, cancel := context.WithTimeout(ctx, 8*time.Second)
			err := c.socket.Ping(wait)
			cancel()
			if err != nil {
				c.socket.CloseNow()
				return
			}
		}
	}
}

func (h *Hub) Serve(w http.ResponseWriter, r *http.Request, session *account.Session) {
	ws, err := websocket.Accept(w, r, &websocket.AcceptOptions{CompressionMode: websocket.CompressionNoContextTakeover})
	if err != nil {
		return
	}
	defer ws.CloseNow()
	ctx, cancel := context.WithDeadline(context.Background(), session.Expires)
	defer cancel()
	c := &Client{User: session.User, token: session.Token, socket: ws, out: make(chan packet, 64)}
	go c.write(ctx)

	h.mu.Lock()
	if prev := h.clients[c.ID]; prev != nil {
		h.game.Disconnect(prev)
		go prev.socket.Close(4001, "账号已在另一页面打开")
	}
	h.clients[c.ID] = c
	h.game.Connect(c)
	h.mu.Unlock()
	for {
		kind, data, err := ws.Read(ctx)
		if err != nil {
			break
		}
		h.mu.Lock()
		if h.clients[c.ID] == c {
			h.game.Receive(c, data, kind == websocket.MessageBinary)
		}
		h.mu.Unlock()
	}
	h.mu.Lock()
	if h.clients[c.ID] == c {
		delete(h.clients, c.ID)
		h.game.Disconnect(c)
	}
	h.mu.Unlock()
}

func (h *Hub) SignOut(token string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for id, c := range h.clients {
		if c.token == token {
			delete(h.clients, id)
			h.game.Disconnect(c)
			go c.socket.Close(4003, "登录状态已更新")
		}
	}
}

// 同一游戏的输入、进出房间和状态推进依次执行，各游戏互不等待。
func (h *Hub) Run(ctx context.Context, interval time.Duration) {
	tick := time.Tick(interval)
	for {
		select {
		case <-ctx.Done():
			h.mu.Lock()
			for id, c := range h.clients {
				delete(h.clients, id)
				h.game.Disconnect(c)
				go c.socket.Close(websocket.StatusGoingAway, "服务重启")
			}
			h.mu.Unlock()
			return
		case now := <-tick:
			h.mu.Lock()
			h.game.Tick(now)
			h.mu.Unlock()
		}
	}
}

func RoomCode() string {
	n, _ := rand.Int(rand.Reader, big.NewInt(900000))
	return fmt.Sprint(100000 + n.Int64())
}
