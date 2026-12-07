package repo

import (
	"context"
	"strings"
	"testing"

	"github.com/frozenbug-dev/homecrate/backend/internal/data/ent"
	"github.com/frozenbug-dev/homecrate/backend/internal/data/ent/attachment"
	"github.com/frozenbug-dev/homecrate/backend/internal/data/ent/entity"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gocloud.dev/blob"
)

// usePhotoWithThumbnail adds a photo to the entity and links a thumbnail to
// it, the way the thumbnail worker does.
func usePhotoWithThumbnail(t *testing.T, ctx context.Context, entityID uuid.UUID, title string) (photo, thumb *ent.Attachment) {
	t.Helper()

	photo, err := tRepos.Attachments.Create(ctx, entityID,
		ItemCreateAttachment{Title: title, Content: strings.NewReader("photo " + title)},
		attachment.TypePhoto, false)
	require.NoError(t, err)

	grp, err := tClient.Group.Get(ctx, tGroup.ID)
	require.NoError(t, err)
	upload, err := tRepos.Attachments.UploadFile(ctx, grp,
		ItemCreateAttachment{Title: title + "-thumb", Content: strings.NewReader("thumbnail " + title)})
	require.NoError(t, err)

	thumb, err = tClient.Attachment.Create().
		SetType(attachment.TypeThumbnail).
		SetTitle(title + "-thumb").
		SetPath(upload.Path).
		SetMimeType("image/webp").
		Save(ctx)
	require.NoError(t, err)
	require.NoError(t, tClient.Attachment.UpdateOneID(photo.ID).SetThumbnailID(thumb.ID).Exec(ctx))

	return photo, thumb
}

func blobExists(t *testing.T, ctx context.Context, path string) bool {
	t.Helper()
	bucket, err := blob.OpenBucket(ctx, tRepos.Attachments.GetConnString())
	require.NoError(t, err)
	defer func() { _ = bucket.Close() }()
	ok, err := bucket.Exists(ctx, tRepos.Attachments.fullPath(path))
	require.NoError(t, err)
	return ok
}

func TestEntityRepository_Duplicate_CopiesPhotoThumbnails(t *testing.T) {
	ctx := context.Background()
	original := useEntities(t, 1)[0]

	cover, coverThumb := usePhotoWithThumbnail(t, ctx, original.ID, "cover.jpg")
	second, secondThumb := usePhotoWithThumbnail(t, ctx, original.ID, "second.heic")
	thumbs := map[string]*ent.Attachment{cover.Path: coverThumb, second.Path: secondThumb}

	dup, err := tRepos.Entities.Duplicate(ctx, tGroup.ID, original.ID, DuplicateOptions{CopyAttachments: true})
	require.NoError(t, err)
	t.Cleanup(func() { _ = tRepos.Entities.Delete(ctx, dup.ID) })

	copied, err := tClient.Attachment.Query().
		Where(attachment.HasEntityWith(entity.ID(dup.ID))).
		WithThumbnail().
		All(ctx)
	require.NoError(t, err)
	require.Len(t, copied, 2)

	for _, att := range copied {
		want := thumbs[att.Path]
		require.NotNil(t, want, "copied attachment %q should share an original file", att.Title)

		got := att.Edges.Thumbnail
		require.NotNil(t, got, "copied photo %q should have a thumbnail", att.Title)
		assert.NotEqual(t, want.ID, got.ID, "the copy gets its own thumbnail row")
		assert.Equal(t, want.Path, got.Path, "the copy's thumbnail shares the original's file")
		assert.Equal(t, attachment.TypeThumbnail, got.Type)

		// The thumbnail is served through the group check on its parent.
		_, err := tRepos.Attachments.Get(ctx, tGroup.ID, got.ID)
		require.NoError(t, err)
	}

	// The original keeps its own thumbnails.
	for _, att := range []*ent.Attachment{cover, second} {
		thumb, err := tClient.Attachment.QueryThumbnail(att).Only(ctx)
		require.NoError(t, err)
		assert.Equal(t, thumbs[att.Path].ID, thumb.ID)
	}
}

func TestEntityRepository_DeleteDuplicate_KeepsSharedFiles(t *testing.T) {
	ctx := context.Background()
	original := useEntities(t, 1)[0]
	photo, thumb := usePhotoWithThumbnail(t, ctx, original.ID, "shared.heic")

	dup, err := tRepos.Entities.Duplicate(ctx, tGroup.ID, original.ID, DuplicateOptions{CopyAttachments: true})
	require.NoError(t, err)
	dupThumb, err := tClient.Attachment.Query().
		Where(attachment.HasThumbnailWith(attachment.HasEntityWith(entity.ID(dup.ID)))).
		Only(ctx)
	require.NoError(t, err)

	// Deleting the copy removes its rows, but the original still uses the files.
	require.NoError(t, tRepos.Entities.Delete(ctx, dup.ID))

	_, err = tClient.Attachment.Get(ctx, dupThumb.ID)
	assert.True(t, ent.IsNotFound(err), "the copy's thumbnail row should be deleted")
	assert.True(t, blobExists(t, ctx, photo.Path), "the original's photo file must survive")
	assert.True(t, blobExists(t, ctx, thumb.Path), "the original's thumbnail file must survive")
	got, err := tClient.Attachment.QueryThumbnail(photo).Only(ctx)
	require.NoError(t, err)
	assert.Equal(t, thumb.ID, got.ID)

	// Deleting the original, the last user, removes the files.
	require.NoError(t, tRepos.Entities.Delete(ctx, original.ID))

	_, err = tClient.Attachment.Get(ctx, thumb.ID)
	assert.True(t, ent.IsNotFound(err), "the original's thumbnail row should be deleted")
	assert.False(t, blobExists(t, ctx, photo.Path))
	assert.False(t, blobExists(t, ctx, thumb.Path))
}

func TestEntityRepository_DeleteOriginal_KeepsDuplicateFiles(t *testing.T) {
	ctx := context.Background()
	original := useEntities(t, 1)[0]
	photo, thumb := usePhotoWithThumbnail(t, ctx, original.ID, "first.heic")

	dup, err := tRepos.Entities.Duplicate(ctx, tGroup.ID, original.ID, DuplicateOptions{CopyAttachments: true})
	require.NoError(t, err)
	t.Cleanup(func() { _ = tRepos.Entities.Delete(ctx, dup.ID) })

	require.NoError(t, tRepos.Entities.Delete(ctx, original.ID))

	_, err = tClient.Attachment.Get(ctx, thumb.ID)
	assert.True(t, ent.IsNotFound(err), "the original's thumbnail row should be deleted")
	assert.True(t, blobExists(t, ctx, photo.Path), "the copy still uses the photo file")
	assert.True(t, blobExists(t, ctx, thumb.Path), "the copy still uses the thumbnail file")

	dupPhoto, err := tClient.Attachment.Query().
		Where(attachment.HasEntityWith(entity.ID(dup.ID))).
		WithThumbnail().
		Only(ctx)
	require.NoError(t, err)
	require.NotNil(t, dupPhoto.Edges.Thumbnail)
	assert.Equal(t, thumb.Path, dupPhoto.Edges.Thumbnail.Path)
}
