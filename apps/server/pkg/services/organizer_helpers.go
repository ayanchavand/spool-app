package services

import (
	"database/sql"
	"encoding/json"
)

// movedItemTagsJSON returns the tags JSON for an item that was just moved or
// renamed. The sidecar travels with the file, so its tags win; folder-derived
// tags are only a fallback for items that have no readable sidecar.
func movedItemTagsJSON(absPath, forwardRel string) string {
	var tags []string
	if meta, err := ReadSidecar(absPath); err == nil && meta != nil {
		tags = meta.Tags
	} else {
		tags = ExtractTagsFromPath(forwardRel)
	}
	if tags == nil {
		tags = []string{}
	}
	b, _ := json.Marshal(tags)
	return string(b)
}

// lookupMediaDims returns the cached width/height of an item (nil when unknown)
// so a move can carry them over to the new cache row.
func lookupMediaDims(database *sql.DB, rel string) (interface{}, interface{}) {
	var w, h interface{}
	if err := database.QueryRow("SELECT width, height FROM media_items WHERE relative_path = ?", rel).Scan(&w, &h); err != nil {
		return nil, nil
	}
	return w, h
}
