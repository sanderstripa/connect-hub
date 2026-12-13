package controller

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
)

// acme.sh is bundled and intentionally updated only with the panel until
// a compatible release has passed the certificate renewal regression suite.
func acmeLatestRelease(c *gin.Context) {
	req, err := http.NewRequestWithContext(c.Request.Context(), http.MethodGet, "https://api.github.com/repos/acmesh-official/acme.sh/releases/latest", nil)
	if err != nil {
		jsonObj(c, nil, err)
		return
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	resp, err := (&http.Client{Timeout: 10 * time.Second}).Do(req)
	if err != nil {
		jsonObj(c, nil, err)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		jsonObj(c, nil, fmt.Errorf("acme.sh release: HTTP %d", resp.StatusCode))
		return
	}
	var result struct {
		Tag string `json:"tag_name"`
	}
	err = json.NewDecoder(io.LimitReader(resp.Body, 2<<20)).Decode(&result)
	jsonObj(c, gin.H{"latest": result.Tag, "panelManaged": true}, err)
}
