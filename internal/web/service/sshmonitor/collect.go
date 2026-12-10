package sshmonitor

import (
	"bufio"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/netip"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type observation struct {
	ID   string `gorm:"primaryKey;size:64"`
	Kind string `gorm:"index:idx_ssh_observation_period,priority:1;size:8"`
	At   int64  `gorm:"index:idx_ssh_observation_period,priority:2"`
	IP   string `gorm:"size:45"`
}

type checkpoint struct {
	ID      string `gorm:"primaryKey;size:100"`
	Offset  int64
	Cursor  string
	First   int64
	At      int64
	Done    bool
	EventAt int64
	Recent  string
}

func (observation) TableName() string { return "ssh_monitor_observations" }
func (checkpoint) TableName() string  { return "ssh_monitor_checkpoints" }

var (
	sshFailure = regexp.MustCompile(`^Failed [a-zA-Z0-9_/-]+ for .+ from (\S+) port \d+`)
	syslogLine = regexp.MustCompile(`^(\S+|[A-Z][a-z]{2} +\d+ \d\d:\d\d:\d\d)\s+\S+\s+sshd(?:-session|-auth)?\[(\d+)\]: (.*)$`)
	banLine    = regexp.MustCompile(`\[([a-zA-Z0-9_-]+)\]\s+Ban\s+(\S+)`)
)

func digest(value string) string {
	hash := sha256.Sum256([]byte(value))
	return hex.EncodeToString(hash[:])
}

func ipAddress(value string) string {
	addr, err := netip.ParseAddr(value)
	if err != nil || addr.Zone() != "" {
		return ""
	}
	return addr.Unmap().String()
}

func entry(kind string, at int64, pid, message string) observation {
	var ip, identity string
	switch kind {
	case "failure":
		if match := sshFailure.FindStringSubmatch(message); match != nil {
			ip = ipAddress(match[1])
			identity = pid + " " + match[0]
		}
	case "ban":
		if match := banLine.FindStringSubmatch(message); match != nil && sshJail(match[1]) {
			ip = ipAddress(match[2])
			identity = match[1] + " " + ip
		}
	}
	if ip == "" || at <= 0 {
		return observation{}
	}
	return observation{ID: digest(fmt.Sprintf("%s %d %s", kind, at, identity)), Kind: kind, At: at, IP: ip}
}

func sshJail(name string) bool {
	name = strings.ToLower(name)
	return name == "ssh" || name == "sshd" || strings.HasPrefix(name, "sshd-") || strings.HasPrefix(name, "ssh-")
}

func fileEntry(kind, line string, modified time.Time) (int64, observation) {
	if kind == "ban" {
		if len(line) < 19 {
			return 0, observation{}
		}
		at, err := time.ParseInLocation("2006-01-02 15:04:05", line[:19], modified.Location())
		if err != nil {
			return 0, observation{}
		}
		return at.Unix(), entry(kind, at.Unix(), "", line[19:])
	}
	match := syslogLine.FindStringSubmatch(line)
	if match == nil {
		return 0, observation{}
	}
	at, err := time.Parse(time.RFC3339Nano, match[1])
	if err != nil {
		at, err = time.ParseInLocation("2006 Jan _2 15:04:05", strconv.Itoa(modified.Year())+" "+match[1], modified.Location())
		if err != nil {
			return 0, observation{}
		}
		if at.After(modified.Add(24 * time.Hour)) {
			at = at.AddDate(-1, 0, 0)
		}
	}
	return at.Unix(), entry(kind, at.Unix(), match[2], match[3])
}

func loadCheckpoint(db *gorm.DB, id string) (checkpoint, error) {
	state := checkpoint{ID: id}
	err := db.Take(&state, "id = ?", id).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		err = nil
	}
	return state, err
}

func saveBatch(db *gorm.DB, state checkpoint, events []observation) error {
	return db.Transaction(func(tx *gorm.DB) error {
		if len(events) > 0 {
			if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&events).Error; err != nil {
				return err
			}
		}
		return tx.Save(&state).Error
	})
}

type occurrences struct {
	at     int64
	counts map[string]int
}

func restoreOccurrences(state checkpoint) occurrences {
	recent := occurrences{at: state.EventAt, counts: make(map[string]int)}
	if state.Recent != "" {
		_ = json.Unmarshal([]byte(state.Recent), &recent.counts)
	}
	return recent
}

func (r occurrences) store(state *checkpoint) {
	data, _ := json.Marshal(r.counts)
	state.EventAt, state.Recent = r.at, string(data)
}

func record(state *checkpoint, recent *occurrences, at int64, event observation, events []observation) []observation {
	if at > 0 && (state.First == 0 || at < state.First) {
		state.First = at
	}
	if at > state.At {
		state.At = at
	}
	if event.ID != "" {
		if recent.at != at {
			recent.at = at
			clear(recent.counts)
		}
		recent.counts[event.ID]++
		// Syslog timestamps can have one-second precision. Preserve repeated
		// failures in one SSH session while merging mirrored journal records.
		if ordinal := recent.counts[event.ID]; ordinal > 1 {
			event.ID = digest(event.ID + ":" + strconv.Itoa(ordinal))
		}
		events = append(events, event)
	}
	return events
}

func collectFile(ctx context.Context, db *gorm.DB, path, kind string) (int64, error) {
	info, err := os.Stat(path)
	if err != nil || !info.Mode().IsRegular() {
		return 0, err
	}
	f, err := os.Open(path)
	if err != nil {
		return 0, err
	}
	defer f.Close()
	compressed := strings.HasSuffix(path, ".gz")
	var stream io.Reader = f
	if compressed {
		id := "archive-" + digest(fmt.Sprintf("%s %d %d", kind, info.Size(), info.ModTime().UnixNano()))
		archive, err := loadCheckpoint(db, id)
		if err != nil || archive.Done {
			return archive.First, err
		}
		reader, err := gzip.NewReader(f)
		if err != nil {
			return 0, err
		}
		defer reader.Close()
		first, err := scanFile(ctx, db, reader, kind, info.ModTime(), nil)
		if err != nil {
			return 0, err
		}
		archive.Done, archive.First = true, first
		return first, saveBatch(db, archive, nil)
	}
	return scanFile(ctx, db, stream, kind, info.ModTime(), f)
}

func scanFile(ctx context.Context, db *gorm.DB, stream io.Reader, kind string, modified time.Time, file *os.File) (int64, error) {
	reader := bufio.NewReaderSize(stream, 64<<10)
	head, err := reader.ReadSlice('\n')
	if err == io.EOF {
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	headLine := string(head)
	state, err := loadCheckpoint(db, "file-"+digest(kind+" "+headLine))
	if err != nil {
		return 0, err
	}
	if file != nil && state.Offset > 0 {
		info, err := file.Stat()
		if err != nil {
			return 0, err
		}
		if state.Offset <= info.Size() {
			if _, err := file.Seek(state.Offset, io.SeekStart); err != nil {
				return 0, err
			}
			reader.Reset(file)
			headLine = ""
		}
	}
	if file == nil && state.Offset > int64(len(headLine)) {
		if _, err := io.CopyN(io.Discard, reader, state.Offset-int64(len(headLine))); err != nil {
			return 0, err
		}
		headLine = ""
	}
	if headLine != "" {
		state.Offset, state.EventAt, state.Recent = 0, 0, ""
	}
	recent := restoreOccurrences(state)
	events := make([]observation, 0, 250)
	lines := 0
	add := func(line string) {
		at, event := fileEntry(kind, strings.TrimRight(line, "\r\n"), modified)
		events = record(&state, &recent, at, event, events)
		state.Offset += int64(len(line))
		lines++
	}
	if headLine != "" {
		add(headLine)
	}
	for ctx.Err() == nil {
		line, readErr := reader.ReadSlice('\n')
		if readErr == io.EOF {
			if file == nil && len(line) != 0 {
				add(string(line))
			}
			break
		}
		if readErr != nil {
			return 0, readErr
		}
		add(string(line))
		if lines == 1000 || len(events) == cap(events) {
			recent.store(&state)
			if err := saveBatch(db, state, events); err != nil {
				return 0, err
			}
			lines, events = 0, events[:0]
		}
	}
	if lines != 0 {
		recent.store(&state)
		if err := saveBatch(db, state, events); err != nil {
			return 0, err
		}
	}
	return state.First, ctx.Err()
}

func collectJournal(ctx context.Context, db *gorm.DB, kind string) (int64, error) {
	state, err := loadCheckpoint(db, "journal-"+kind)
	if err != nil {
		return 0, err
	}
	first, err := readJournal(ctx, db, kind, state, true)
	if err != nil && state.Cursor != "" && ctx.Err() == nil {
		return readJournal(ctx, db, kind, state, false)
	}
	return first, err
}

func readJournal(ctx context.Context, db *gorm.DB, kind string, state checkpoint, useCursor bool) (int64, error) {
	args := []string{"--quiet", "--no-pager", "--output=json", "--output-fields=MESSAGE,SYSLOG_PID,_PID"}
	if state.Cursor != "" && useCursor {
		args = append(args, "--after-cursor="+state.Cursor)
	} else if state.At > 0 {
		// If a journal file was vacuumed, resume at the last known second
		// and let the event IDs remove the overlap.
		args = append(args, "--since=@"+strconv.FormatInt(state.At, 10))
		state.EventAt, state.Recent = 0, ""
	}
	if kind == "ban" {
		args = append(args, "_SYSTEMD_UNIT=fail2ban.service")
	} else {
		args = append(args, "_COMM=sshd", "_COMM=sshd-session", "_COMM=sshd-auth")
	}
	cmd := exec.CommandContext(ctx, "journalctl", args...)
	output, err := cmd.StdoutPipe()
	if err != nil {
		return 0, err
	}
	if err := cmd.Start(); err != nil {
		return 0, err
	}
	defer func() {
		if cmd.ProcessState == nil {
			_ = cmd.Process.Kill()
			_ = cmd.Wait()
		}
	}()
	scanner := bufio.NewScanner(output)
	scanner.Buffer(make([]byte, 4096), 1<<20)
	recent := restoreOccurrences(state)
	events := make([]observation, 0, 250)
	lines := 0
	for scanner.Scan() {
		var row struct {
			Message   string `json:"MESSAGE"`
			Cursor    string `json:"__CURSOR"`
			Timestamp string `json:"__REALTIME_TIMESTAMP"`
			PID       string `json:"_PID"`
			SyslogPID string `json:"SYSLOG_PID"`
		}
		if json.Unmarshal(scanner.Bytes(), &row) != nil || row.Cursor == "" {
			continue
		}
		micros, _ := strconv.ParseInt(row.Timestamp, 10, 64)
		at := micros / 1_000_000
		pid := row.SyslogPID
		if pid == "" {
			pid = row.PID
		}
		events = record(&state, &recent, at, entry(kind, at, pid, row.Message), events)
		state.Cursor = row.Cursor
		lines++
		if lines == 1000 || len(events) == cap(events) {
			recent.store(&state)
			if err := saveBatch(db, state, events); err != nil {
				return 0, err
			}
			lines, events = 0, events[:0]
		}
	}
	if lines != 0 {
		recent.store(&state)
		if err := saveBatch(db, state, events); err != nil {
			return 0, err
		}
	}
	if err := scanner.Err(); err != nil {
		return 0, err
	}
	if err := cmd.Wait(); err != nil {
		return 0, err
	}
	return state.First, nil
}

func collect(ctx context.Context, db *gorm.DB, kind string, logs ...string) int64 {
	if runtime.GOOS != "linux" {
		return 0
	}
	journalContext, cancel := context.WithTimeout(ctx, 15*time.Second)
	first, _ := collectJournal(journalContext, db, kind)
	cancel()
	for _, pattern := range logs {
		paths, _ := filepath.Glob(pattern)
		for _, path := range paths {
			if ctx.Err() != nil {
				return first
			}
			at, err := collectFile(ctx, db, path, kind)
			if err == nil && at > 0 && (first == 0 || at < first) {
				first = at
			}
		}
	}
	return first
}
