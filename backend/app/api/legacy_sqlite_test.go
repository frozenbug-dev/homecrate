package main

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
)

func writeFile(t *testing.T, path, content string) {
	t.Helper()
	require.NoError(t, os.WriteFile(path, []byte(content), 0o600))
}

func readFile(t *testing.T, path string) string {
	t.Helper()
	b, err := os.ReadFile(path)
	require.NoError(t, err)
	return string(b)
}

func TestMigrateLegacySqliteFile_RenamesDatabaseAndSidecars(t *testing.T) {
	dir := t.TempDir()
	writeFile(t, filepath.Join(dir, "homebox.db"), "db")
	writeFile(t, filepath.Join(dir, "homebox.db-wal"), "wal")

	target := filepath.Join(dir, "homecrate.db")
	require.NoError(t, migrateLegacySqliteFile(target))

	require.Equal(t, "db", readFile(t, target))
	require.Equal(t, "wal", readFile(t, target+"-wal"))
	require.NoFileExists(t, filepath.Join(dir, "homebox.db"))
	require.NoFileExists(t, filepath.Join(dir, "homebox.db-wal"))
	require.NoFileExists(t, target+"-shm")
}

func TestMigrateLegacySqliteFile_KeepsExistingTarget(t *testing.T) {
	dir := t.TempDir()
	writeFile(t, filepath.Join(dir, "homebox.db"), "old")
	target := filepath.Join(dir, "homecrate.db")
	writeFile(t, target, "new")

	require.NoError(t, migrateLegacySqliteFile(target))

	require.Equal(t, "new", readFile(t, target))
	require.Equal(t, "old", readFile(t, filepath.Join(dir, "homebox.db")))
}

func TestMigrateLegacySqliteFile_IgnoresCustomPath(t *testing.T) {
	dir := t.TempDir()
	writeFile(t, filepath.Join(dir, "homebox.db"), "old")
	target := filepath.Join(dir, "inventory.db")

	require.NoError(t, migrateLegacySqliteFile(target))

	require.NoFileExists(t, target)
	require.FileExists(t, filepath.Join(dir, "homebox.db"))
}

func TestMigrateLegacySqliteFile_NothingToMigrate(t *testing.T) {
	target := filepath.Join(t.TempDir(), "homecrate.db")
	require.NoError(t, migrateLegacySqliteFile(target))
	require.NoFileExists(t, target)
}
