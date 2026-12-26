package main

import "github.com/kkqy/vibegame/games/bman/server"

func init() { games["bman"] = bman.Open }
