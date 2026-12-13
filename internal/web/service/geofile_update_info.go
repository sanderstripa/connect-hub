package service

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/config"
)

type GeoUpdateInfo struct {
	File             string `json:"file"`
	Source           string `json:"source"`
	Installed        bool   `json:"installed"`
	InstalledVersion string `json:"installedVersion,omitempty"`
	LatestVersion    string `json:"latestVersion,omitempty"`
	LastUpdated      int64  `json:"lastUpdated,omitempty"`
	Error            string `json:"error,omitempty"`
}

func readGeoUpdateInfo() map[string]GeoUpdateInfo {
	result := map[string]GeoUpdateInfo{}
	raw, err := os.ReadFile(filepath.Join(config.GetBinFolderPath(), "geofile-update-info.json"))
	if err == nil {
		_ = json.Unmarshal(raw, &result)
	}
	return result
}

func persistGeoUpdateInfo(files []stagedGeofile) error {
	data := readGeoUpdateInfo()
	for _, file := range files {
		name := filepath.Base(file.destPath)
		data[name] = GeoUpdateInfo{File: name, Installed: true, InstalledVersion: file.tag, LastUpdated: time.Now().Unix()}
	}
	raw, err := json.Marshal(data)
	if err != nil {
		return err
	}
	path := filepath.Join(config.GetBinFolderPath(), "geofile-update-info.json")
	tmp, err := os.CreateTemp(filepath.Dir(path), ".geofile-info-")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err = tmp.Write(raw); err != nil {
		_ = tmp.Close()
		return err
	}
	if err = tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}

func (s *ServerService) GetGeoUpdateInfo(check bool) []GeoUpdateInfo {
	current := readGeoUpdateInfo()
	results := make([]GeoUpdateInfo, 0, len(geofileAllowlist))
	tags := map[string]string{}
	errs := map[string]string{}
	client := s.settingService.NewProxiedHTTPClient(8 * time.Second)
	for name, entry := range geofileAllowlist {
		row := current[name]
		row.File, row.Source = name, entry.latestURL()
		_, err := os.Stat(filepath.Join(config.GetBinFolderPath(), name))
		row.Installed = err == nil
		if check {
			if _, ok := tags[entry.Repo]; !ok {
				tag, err := resolveGeofileTag(client, entry.latestURL())
				tags[entry.Repo] = tag
				if err != nil {
					errs[entry.Repo] = err.Error()
				}
			}
			row.LatestVersion, row.Error = tags[entry.Repo], errs[entry.Repo]
		}
		results = append(results, row)
	}
	slices.SortFunc(results, func(a, b GeoUpdateInfo) int { return strings.Compare(a.File, b.File) })
	return results
}
