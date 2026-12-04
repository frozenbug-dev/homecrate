package main

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"

	"github.com/rs/zerolog/log"
)

const (
	sqliteFileName       = "homecrate.db"
	legacySqliteFileName = "homebox.db"
)

// sqliteSidecarSuffixes are the files SQLite keeps next to the main database
// file. They must move with it, or uncommitted WAL pages are lost.
var sqliteSidecarSuffixes = []string{"", "-wal", "-shm", "-journal"}

// migrateLegacySqliteFile renames a database left behind by the Homebox era
// (homebox.db) to homecrate.db, so installs that relied on the default path
// keep their data after the rename. It only acts when the configured file is
// the default homecrate.db, that file does not exist yet, and homebox.db
// exists in the same directory. Anything else is left untouched.
func migrateLegacySqliteFile(dbFilePath string) error {
	if filepath.Base(dbFilePath) != sqliteFileName {
		return nil
	}
	if _, err := os.Stat(dbFilePath); err == nil || !errors.Is(err, fs.ErrNotExist) {
		return nil
	}

	legacyPath := filepath.Join(filepath.Dir(dbFilePath), legacySqliteFileName)
	if _, err := os.Stat(legacyPath); err != nil {
		return nil
	}

	for _, suffix := range sqliteSidecarSuffixes {
		from, to := legacyPath+suffix, dbFilePath+suffix
		if _, err := os.Stat(from); errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err := os.Rename(from, to); err != nil {
			return fmt.Errorf("rename %s to %s: %w", from, to, err)
		}
	}

	log.Warn().
		Str("from", legacyPath).
		Str("to", dbFilePath).
		Msg("renamed legacy Homebox database to the Homecrate default")
	return nil
}
