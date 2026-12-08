package main

import (
	"fmt"
	"github.com/repopilot/demo/internal/store"
)

type RepoHandler struct {
	Name string
}

func HealthCheck() string {
	fmt.Println("ok")
	return store.Status()
}
