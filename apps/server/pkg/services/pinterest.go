package services

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"

	"reference-vault/server/pkg/models"
)

const (
	defaultUserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

type PinterestTarget struct {
	Type         string // "board", "section", "pin", "user", "image"
	Username     string
	BoardSlug    string
	SectionSlug  string
	PinID        string
	ImageURL     string
	CanonicalURL string
}

// ResolvePinterestURL normalizes input URLs, follows shortlinks (pin.it), and parses target components.
func ResolvePinterestURL(rawURL string) (PinterestTarget, error) {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return PinterestTarget{}, errors.New("Pinterest URL must not be empty")
	}

	if !strings.HasPrefix(trimmed, "http://") && !strings.HasPrefix(trimmed, "https://") {
		trimmed = "https://" + trimmed
	}

	parsed, err := url.Parse(trimmed)
	if err != nil {
		return PinterestTarget{}, fmt.Errorf("invalid URL format: %w", err)
	}

	client := &http.Client{
		Timeout: 15 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 10 {
				return errors.New("stopped after 10 redirects")
			}
			req.Header.Set("User-Agent", defaultUserAgent)
			req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
			return nil
		},
	}

	resolvedURL := trimmed
	hostLower := strings.ToLower(parsed.Host)

	// If direct image URL from Pinterest CDN
	if strings.Contains(hostLower, "pinimg.com") {
		return PinterestTarget{
			Type:         "image",
			ImageURL:     trimmed,
			CanonicalURL: trimmed,
		}, nil
	}

	// If shortlink (pin.it) or needs redirect resolution
	if strings.Contains(hostLower, "pin.it") {
		req, reqErr := http.NewRequest("GET", trimmed, nil)
		if reqErr == nil {
			req.Header.Set("User-Agent", defaultUserAgent)
			req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
			resp, respErr := client.Do(req)
			if respErr == nil {
				defer resp.Body.Close()
				resolvedURL = resp.Request.URL.String()
			}
		}
	}

	parsedFinal, err := url.Parse(resolvedURL)
	if err != nil {
		return PinterestTarget{}, fmt.Errorf("failed to parse resolved URL: %w", err)
	}

	finalHost := strings.ToLower(parsedFinal.Host)
	if !strings.Contains(finalHost, "pinterest.") && !strings.Contains(finalHost, "pin.it") && !strings.Contains(finalHost, "pinimg.com") {
		return PinterestTarget{}, fmt.Errorf("not a recognized Pinterest URL: %s", finalHost)
	}

	cleanPath := strings.Trim(parsedFinal.Path, "/")
	parts := strings.Split(cleanPath, "/")

	// Filter out empty parts
	filteredParts := make([]string, 0, len(parts))
	for _, p := range parts {
		pTrim := strings.TrimSpace(p)
		if pTrim != "" {
			filteredParts = append(filteredParts, pTrim)
		}
	}
	parts = filteredParts

	// Normalize canonical www.pinterest.com URL
	canonicalURL := fmt.Sprintf("https://www.pinterest.com/%s/", cleanPath)
	if len(parts) == 0 {
		return PinterestTarget{}, errors.New("Pinterest URL does not point to a board, section, or pin")
	}

	target := PinterestTarget{
		CanonicalURL: canonicalURL,
	}

	// Single Pin: /pin/{id}/
	if parts[0] == "pin" && len(parts) >= 2 {
		target.Type = "pin"
		target.PinID = parts[1]
		return target, nil
	}

	// User profile only: /{username}/ or /{username}/_saved/ or /{username}/pins/
	if len(parts) == 1 {
		target.Type = "user"
		target.Username = parts[0]
		return target, nil
	}
	if len(parts) == 2 && (parts[1] == "_saved" || parts[1] == "_created" || parts[1] == "pins" || parts[1] == "boards") {
		target.Type = "user"
		target.Username = parts[0]
		return target, nil
	}

	// Board: /{username}/{board_slug}/
	if len(parts) == 2 {
		target.Type = "board"
		target.Username = parts[0]
		target.BoardSlug = parts[1]
		return target, nil
	}

	// Section: /{username}/{board_slug}/{section_slug}/
	if len(parts) >= 3 {
		if parts[2] == "pins" || parts[2] == "_saved" || parts[2] == "_created" {
			target.Type = "board"
			target.Username = parts[0]
			target.BoardSlug = parts[1]
			return target, nil
		}
		target.Type = "section"
		target.Username = parts[0]
		target.BoardSlug = parts[1]
		target.SectionSlug = parts[2]
		return target, nil
	}

	target.Type = "board"
	target.Username = parts[0]
	return target, nil
}

// Structs for Pinterest Resource API
type rawPinterestResourceWrapper struct {
	ResourceResponse struct {
		Status   string          `json:"status"`
		Code     int             `json:"code"`
		Message  string          `json:"message"`
		Bookmark string          `json:"bookmark"`
		Data     json.RawMessage `json:"data"`
		Error    *struct {
			Status     string `json:"status"`
			HTTPStatus int    `json:"http_status"`
			Code       int    `json:"code"`
			Message    string `json:"message"`
		} `json:"error"`
	} `json:"resource_response"`
	Resource struct {
		Options struct {
			Bookmarks []string `json:"bookmarks"`
		} `json:"options"`
	} `json:"resource"`
}

type rawPinterestBoardInfo struct {
	ID             string `json:"id"`
	NodeID         string `json:"node_id"`
	Name           string `json:"name"`
	Description    string `json:"description"`
	URL            string `json:"url"`
	PinCount       int    `json:"pin_count"`
	ImageCoverURL  string `json:"image_cover_url"`
	ImageThumbnail string `json:"image_thumbnail_url"`
	Owner          struct {
		Username string `json:"username"`
		FullName string `json:"full_name"`
	} `json:"owner"`
}

type rawPinterestSectionInfo struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Slug     string `json:"slug"`
	PinCount int    `json:"pin_count"`
}

// createPinterestSession creates an HTTP client with CookieJar and initial CSRF token
func createPinterestSession() (*http.Client, string, error) {
	jar, err := cookiejar.New(nil)
	if err != nil {
		return nil, "", err
	}
	client := &http.Client{
		Jar:     jar,
		Timeout: 25 * time.Second,
	}

	initReq, err := http.NewRequest("GET", "https://www.pinterest.com/", nil)
	if err != nil {
		return nil, "", err
	}
	initReq.Header.Set("User-Agent", defaultUserAgent)
	initReq.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
	initReq.Header.Set("Accept-Language", "en-US,en;q=0.9")

	initResp, err := client.Do(initReq)
	if err != nil {
		return nil, "", fmt.Errorf("failed to connect to Pinterest: %w", err)
	}
	defer initResp.Body.Close()

	var csrfToken string
	for _, c := range initResp.Cookies() {
		if c.Name == "csrftoken" || c.Name == "csrftoken_v2" {
			csrfToken = c.Value
			break
		}
	}
	if csrfToken == "" {
		csrfToken = "1"
	}

	return client, csrfToken, nil
}

// parsePinterestPinItem parses a heterogeneous JSON item from Pinterest feeds safely.
func parsePinterestPinItem(raw []byte) (*models.PinterestPinItem, bool) {
	var itemMap map[string]interface{}
	if err := json.Unmarshal(raw, &itemMap); err != nil {
		return nil, false
	}

	// Check if this item is a non-pin module (e.g. interstitial stories, ads, related topics)
	itemType, _ := itemMap["type"].(string)
	if itemType != "" && itemType != "pin" {
		if itemMap["images"] == nil && itemMap["videos"] == nil && itemMap["story_pin_data"] == nil {
			return nil, false
		}
	}

	id := ""
	if idVal, ok := itemMap["id"]; ok && idVal != nil {
		id = fmt.Sprintf("%v", idVal)
	}
	if id == "" {
		if nodeID, ok := itemMap["node_id"].(string); ok {
			id = nodeID
		}
	}
	if id == "" {
		return nil, false
	}

	// Extract title (handling string, map with text/format, grid_title, rich_summary)
	var title string
	if tStr, ok := itemMap["title"].(string); ok && strings.TrimSpace(tStr) != "" {
		title = strings.TrimSpace(tStr)
	} else if gtStr, ok := itemMap["grid_title"].(string); ok && strings.TrimSpace(gtStr) != "" {
		title = strings.TrimSpace(gtStr)
	} else if tMap, ok := itemMap["title"].(map[string]interface{}); ok {
		if text, ok := tMap["text"].(string); ok && strings.TrimSpace(text) != "" {
			title = strings.TrimSpace(text)
		} else if format, ok := tMap["format"].(string); ok && strings.TrimSpace(format) != "" {
			title = strings.TrimSpace(format)
		}
	}
	if title == "" {
		if rsMap, ok := itemMap["rich_summary"].(map[string]interface{}); ok {
			if dn, ok := rsMap["display_name"].(string); ok && strings.TrimSpace(dn) != "" {
				title = strings.TrimSpace(dn)
			} else if rt, ok := rsMap["title"].(string); ok && strings.TrimSpace(rt) != "" {
				title = strings.TrimSpace(rt)
			}
		}
	}

	// Extract description (handling string or map)
	var desc string
	if dStr, ok := itemMap["description"].(string); ok && strings.TrimSpace(dStr) != "" {
		desc = strings.TrimSpace(dStr)
	} else if dMap, ok := itemMap["description"].(map[string]interface{}); ok {
		if text, ok := dMap["text"].(string); ok && strings.TrimSpace(text) != "" {
			desc = strings.TrimSpace(text)
		}
	}

	if title == "" && desc != "" {
		title = extractPinTitle(desc)
	}
	if title == "" {
		title = "Untitled Pin"
	}

	// Extract link / sourceURL
	var sourceURL *string
	if link, ok := itemMap["link"].(string); ok && strings.TrimSpace(link) != "" {
		s := strings.TrimSpace(link)
		sourceURL = &s
	}

	// Extract pinner
	var pinnerName *string
	if pinnerMap, ok := itemMap["pinner"].(map[string]interface{}); ok {
		if fn, ok := pinnerMap["full_name"].(string); ok && strings.TrimSpace(fn) != "" {
			fnTrim := strings.TrimSpace(fn)
			pinnerName = &fnTrim
		} else if un, ok := pinnerMap["username"].(string); ok && strings.TrimSpace(un) != "" {
			unTrim := strings.TrimSpace(un)
			pinnerName = &unTrim
		}
	}

	var imgURL string
	var thumbURL string
	var width *int
	var height *int

	// Extract images (priority: orig -> 736x -> 564x -> 474x -> 236x)
	if imagesMap, ok := itemMap["images"].(map[string]interface{}); ok {
		for _, sizeKey := range []string{"orig", "736x", "564x", "474x", "236x"} {
			if sizeObj, exists := imagesMap[sizeKey].(map[string]interface{}); exists {
				if u, ok := sizeObj["url"].(string); ok && u != "" {
					if imgURL == "" {
						if sizeKey == "orig" {
							imgURL = u
						} else {
							imgURL = GetOriginalImageURL(u)
						}
						if w, ok := sizeObj["width"].(float64); ok && w > 0 {
							wInt := int(w)
							width = &wInt
						}
						if h, ok := sizeObj["height"].(float64); ok && h > 0 {
							hInt := int(h)
							height = &hInt
						}
					}
					if thumbURL == "" && (sizeKey == "236x" || sizeKey == "474x" || sizeKey == "564x") {
						thumbURL = u
					}
				}
			}
		}
	}

	// Story pin image/video fallback
	if imgURL == "" {
		if storyData, ok := itemMap["story_pin_data"].(map[string]interface{}); ok {
			if pages, ok := storyData["pages"].([]interface{}); ok && len(pages) > 0 {
				if firstPage, ok := pages[0].(map[string]interface{}); ok {
					if blocks, ok := firstPage["blocks"].([]interface{}); ok && len(blocks) > 0 {
						if firstBlock, ok := blocks[0].(map[string]interface{}); ok {
							// Try image first
							if imageObj, ok := firstBlock["image"].(map[string]interface{}); ok {
								if imagesMap, ok := imageObj["images"].(map[string]interface{}); ok {
									if origObj, ok := imagesMap["orig"].(map[string]interface{}); ok {
										if u, ok := origObj["url"].(string); ok && u != "" {
											imgURL = u
										}
									}
								}
							}
							// Try video if no image found (story/idea pin with video block)
							if imgURL == "" {
								if videoObj, ok := firstBlock["video"].(map[string]interface{}); ok {
									if videoList, ok := videoObj["video_list"].(map[string]interface{}); ok {
										for _, vKey := range []string{"V_1080P", "V_EXP7", "V_720P", "V_720P7", "V_480P", "V_480P7"} {
											if vObj, exists := videoList[vKey].(map[string]interface{}); exists {
												if vu, ok := vObj["url"].(string); ok && vu != "" && strings.Contains(strings.ToLower(vu), ".mp4") {
													imgURL = vu
													if vw, ok := vObj["width"].(float64); ok && vw > 0 {
														wInt := int(vw)
														width = &wInt
													}
													if vh, ok := vObj["height"].(float64); ok && vh > 0 {
														hInt := int(vh)
														height = &hInt
													}
													break
												}
											}
										}
										// Fallback: any mp4 in the video_list
										if imgURL == "" {
											for _, vAny := range videoList {
												if vObj, ok := vAny.(map[string]interface{}); ok {
													if vu, ok := vObj["url"].(string); ok && vu != "" && strings.Contains(strings.ToLower(vu), ".mp4") {
														imgURL = vu
														break
													}
												}
											}
										}
									}
								}
							}
						}
					}
				}
			}
		}
	}

	if thumbURL == "" && imgURL != "" {
		thumbURL = imgURL
	}

	// Extract video stream if available
	var videoURL string
	if videosMap, ok := itemMap["videos"].(map[string]interface{}); ok {
		if videoList, ok := videosMap["video_list"].(map[string]interface{}); ok {
			for _, vKey := range []string{"V_1080P", "V_EXP7", "V_720P", "V_720P7", "V_480P", "V_480P7"} {
				if vObj, exists := videoList[vKey].(map[string]interface{}); exists {
					if vu, ok := vObj["url"].(string); ok && vu != "" && strings.Contains(strings.ToLower(vu), ".mp4") {
						videoURL = vu
						if vw, ok := vObj["width"].(float64); ok && vw > 0 {
							wInt := int(vw)
							width = &wInt
						}
						if vh, ok := vObj["height"].(float64); ok && vh > 0 {
							hInt := int(vh)
							height = &hInt
						}
						break
					}
				}
			}
			if videoURL == "" {
				for _, vAny := range videoList {
					if vObj, ok := vAny.(map[string]interface{}); ok {
						if vu, ok := vObj["url"].(string); ok && vu != "" && strings.Contains(strings.ToLower(vu), ".mp4") {
							videoURL = vu
							break
						}
					}
				}
			}
		}
	}

	if videoURL != "" {
		imgURL = videoURL
	}

	if imgURL == "" {
		return nil, false
	}

	return &models.PinterestPinItem{
		ID:           id,
		Title:        extractPinTitle(title),
		Description:  desc,
		ImageURL:     imgURL,
		ThumbnailURL: thumbURL,
		SourceURL:    sourceURL,
		Pinner:       pinnerName,
		Width:        width,
		Height:       height,
	}, true
}

func executePinterestResourceGet(client *http.Client, csrfToken, resourceName, sourcePath, dataJSON string) (*rawPinterestResourceWrapper, error) {
	reqURL := fmt.Sprintf("https://www.pinterest.com/resource/%s/get/?source_url=%s&data=%s",
		resourceName, url.QueryEscape(sourcePath), url.QueryEscape(dataJSON))

	req, err := http.NewRequest("GET", reqURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", defaultUserAgent)
	req.Header.Set("X-Requested-With", "XMLHttpRequest")
	req.Header.Set("X-Pinterest-AppState", "active")
	req.Header.Set("X-Pinterest-PWS-Handler", "www/[username]/[slug].js")
	req.Header.Set("X-Pinterest-Source-Url", sourcePath)
	req.Header.Set("X-CSRFToken", csrfToken)
	req.Header.Set("Accept", "application/json, text/javascript, */*, q=0.01")
	req.Header.Set("Referer", "https://www.pinterest.com"+sourcePath)

	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("failed to query Pinterest %s: %w", resourceName, err)
	}
	defer resp.Body.Close()

	bodyBytes, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}

	var wrapper rawPinterestResourceWrapper
	if err := json.Unmarshal(bodyBytes, &wrapper); err != nil {
		return nil, fmt.Errorf("failed to decode Pinterest response: %w", err)
	}

	if wrapper.ResourceResponse.Error != nil {
		errMsg := wrapper.ResourceResponse.Error.Message
		return nil, fmt.Errorf("Pinterest error: %s", errMsg)
	}

	return &wrapper, nil
}

func fetchPinsBatch(client *http.Client, csrfToken, resourceName, sourcePath string, optionsMap map[string]interface{}) ([]models.PinterestPinItem, string, error) {
	dataMap := map[string]interface{}{
		"options": optionsMap,
		"context": map[string]interface{}{},
	}
	dataBytes, err := json.Marshal(dataMap)
	if err != nil {
		return nil, "", err
	}

	wrapper, err := executePinterestResourceGet(client, csrfToken, resourceName, sourcePath, string(dataBytes))
	if err != nil {
		return nil, "", err
	}

	var rawItems []json.RawMessage
	if err := json.Unmarshal(wrapper.ResourceResponse.Data, &rawItems); err != nil {
		// Try single item if object
		if pin, ok := parsePinterestPinItem(wrapper.ResourceResponse.Data); ok {
			return []models.PinterestPinItem{*pin}, "", nil
		}
		return nil, "", fmt.Errorf("failed to parse feed items: %w", err)
	}

	pins := make([]models.PinterestPinItem, 0, len(rawItems))
	for _, rawItem := range rawItems {
		if pin, ok := parsePinterestPinItem(rawItem); ok {
			pins = append(pins, *pin)
		}
	}

	nextBookmark := wrapper.ResourceResponse.Bookmark
	if nextBookmark == "-end-" {
		nextBookmark = ""
	}

	return pins, nextBookmark, nil
}

// fetchPinterestBoardInfoWithSession is the internal implementation of board info fetching,
// accepting a pre-created HTTP session so it can be shared with pagination callers.
func fetchPinterestBoardInfoWithSession(client *http.Client, csrfToken string, target PinterestTarget) (*models.PinterestPreviewResponse, error) {
	// ── Case 1: Direct Image URL ──
	if target.Type == "image" {
		orig := GetOriginalImageURL(target.ImageURL)
		pin := models.PinterestPinItem{
			ID:           "img_" + RandomShortUUID(),
			Title:        "Pinterest Image",
			ImageURL:     orig,
			ThumbnailURL: target.ImageURL,
			SourceURL:    &target.ImageURL,
		}
		return &models.PinterestPreviewResponse{
			URL:           target.CanonicalURL,
			BoardName:     "Pinterest Image",
			BoardSlug:     "image",
			Username:      "pinterest",
			PinCount:      1,
			CoverImageURL: &orig,
			PreviewPins:   []models.PinterestPinItem{pin},
		}, nil
	}

	// ── Case 2: Single Pin (/pin/{id}/) ──
	if target.Type == "pin" {
		pinPath := fmt.Sprintf("/pin/%s/", target.PinID)
		pinDataJSON := fmt.Sprintf(`{"options":{"id":"%s","field_set_key":"detailed"},"context":{}}`, target.PinID)

		wrapper, err := executePinterestResourceGet(client, csrfToken, "PinResource", pinPath, pinDataJSON)
		if err == nil && len(wrapper.ResourceResponse.Data) > 0 {
			if pin, ok := parsePinterestPinItem(wrapper.ResourceResponse.Data); ok {
				boardName := pin.Title
				if boardName == "" || boardName == "Untitled Pin" {
					boardName = fmt.Sprintf("Pin %s", target.PinID)
				}
				return &models.PinterestPreviewResponse{
					URL:           target.CanonicalURL,
					BoardName:     boardName,
					BoardSlug:     fmt.Sprintf("pin-%s", target.PinID),
					Username:      target.Username,
					AuthorName:    pin.Pinner,
					Description:   &pin.Description,
					CoverImageURL: &pin.ImageURL,
					PinCount:      1,
					PreviewPins:   []models.PinterestPinItem{*pin},
				}, nil
			}
		}

		// Fallback to HTML scraping for single pin
		return fetchPinterestPreviewViaHTMLScraping(client, target)
	}

	// ── Case 3: Board Section (/{username}/{board_slug}/{section_slug}/) ──
	if target.Type == "section" {
		boardPath := fmt.Sprintf("/%s/%s/", target.Username, target.BoardSlug)
		boardDataJSON := fmt.Sprintf(`{"options":{"slug":"%s","username":"%s","field_set_key":"detailed"},"context":{}}`, target.BoardSlug, target.Username)

		wrapper, err := executePinterestResourceGet(client, csrfToken, "BoardResource", boardPath, boardDataJSON)
		if err != nil {
			return nil, err
		}

		var boardInfo rawPinterestBoardInfo
		_ = json.Unmarshal(wrapper.ResourceResponse.Data, &boardInfo)
		boardID := boardInfo.ID
		if boardID == "" {
			boardID = boardInfo.NodeID
		}

		// Find section ID via BoardSectionsResource
		sectionsDataJSON := fmt.Sprintf(`{"options":{"board_id":"%s"},"context":{}}`, boardID)
		sectionsWrapper, sErr := executePinterestResourceGet(client, csrfToken, "BoardSectionsResource", boardPath, sectionsDataJSON)

		var targetSectionID string
		var sectionTitle string
		var sectionPinCount int

		if sErr == nil {
			var sections []rawPinterestSectionInfo
			if json.Unmarshal(sectionsWrapper.ResourceResponse.Data, &sections) == nil {
				for _, s := range sections {
					if strings.EqualFold(s.Slug, target.SectionSlug) || strings.EqualFold(SanitizeDirectoryName(s.Title), target.SectionSlug) {
						targetSectionID = s.ID
						sectionTitle = s.Title
						sectionPinCount = s.PinCount
						break
					}
				}
			}
		}

		if targetSectionID != "" {
			sectionPath := fmt.Sprintf("/%s/%s/%s/", target.Username, target.BoardSlug, target.SectionSlug)
			pins, _, _ := fetchPinsBatch(client, csrfToken, "BoardSectionPinsResource", sectionPath, map[string]interface{}{
				"section_id":    targetSectionID,
				"field_set_key": "react_grid_pin",
				"page_size":     50,
			})

			displayTitle := fmt.Sprintf("%s - %s", boardInfo.Name, sectionTitle)
			pinCount := sectionPinCount
			if pinCount < len(pins) {
				pinCount = len(pins)
			}

			return &models.PinterestPreviewResponse{
				URL:           target.CanonicalURL,
				BoardName:     displayTitle,
				BoardSlug:     fmt.Sprintf("%s-%s", target.BoardSlug, target.SectionSlug),
				Username:      target.Username,
				AuthorName:    &boardInfo.Owner.FullName,
				Description:   &boardInfo.Description,
				CoverImageURL: &boardInfo.ImageCoverURL,
				PinCount:      pinCount,
				PreviewPins:   pins,
			}, nil
		}
	}

	// ── Case 4: Standard Board (/{username}/{board_slug}/) ──
	if target.Type == "board" {
		boardPath := fmt.Sprintf("/%s/%s/", target.Username, target.BoardSlug)
		boardDataJSON := fmt.Sprintf(`{"options":{"slug":"%s","username":"%s","field_set_key":"detailed"},"context":{}}`, target.BoardSlug, target.Username)

		wrapper, err := executePinterestResourceGet(client, csrfToken, "BoardResource", boardPath, boardDataJSON)
		if err != nil {
			if strings.Contains(strings.ToLower(err.Error()), "not found") || strings.Contains(strings.ToLower(err.Error()), "404") {
				return nil, fmt.Errorf("Pinterest board '%s/%s' was not found or is set to Secret/Private. If this is your board, please set it to Public in Pinterest settings.", target.Username, target.BoardSlug)
			}
			return nil, err
		}

		var boardInfo rawPinterestBoardInfo
		if err := json.Unmarshal(wrapper.ResourceResponse.Data, &boardInfo); err != nil {
			return nil, fmt.Errorf("failed to parse Pinterest board details: %w", err)
		}

		boardID := boardInfo.ID
		if boardID == "" {
			boardID = boardInfo.NodeID
		}

		boardName := boardInfo.Name
		if boardName == "" {
			boardName = target.BoardSlug
		}

		var authorName *string
		if boardInfo.Owner.FullName != "" {
			authorName = &boardInfo.Owner.FullName
		} else if boardInfo.Owner.Username != "" {
			authorName = &boardInfo.Owner.Username
		}

		var description *string
		if boardInfo.Description != "" {
			description = &boardInfo.Description
		}

		var coverImage *string
		if boardInfo.ImageCoverURL != "" {
			coverImage = &boardInfo.ImageCoverURL
		} else if boardInfo.ImageThumbnail != "" {
			coverImage = &boardInfo.ImageThumbnail
		}

		// Fetch first batch of pins
		pins, _, _ := fetchPinsBatch(client, csrfToken, "BoardFeedResource", boardPath, map[string]interface{}{
			"board_id":      boardID,
			"field_set_key": "react_grid_pin",
			"page_size":     50,
		})

		pinCount := boardInfo.PinCount
		if pinCount < len(pins) {
			pinCount = len(pins)
		}

		return &models.PinterestPreviewResponse{
			URL:           target.CanonicalURL,
			BoardName:     boardName,
			BoardSlug:     target.BoardSlug,
			Username:      target.Username,
			AuthorName:    authorName,
			Description:   description,
			CoverImageURL: coverImage,
			PinCount:      pinCount,
			PreviewPins:   pins,
		}, nil
	}

	// ── Case 5: User Profile Pins (/{username}/) ──
	if target.Type == "user" {
		userPath := fmt.Sprintf("/%s/", target.Username)
		pins, _, _ := fetchPinsBatch(client, csrfToken, "UserPinsResource", userPath, map[string]interface{}{
			"username":      target.Username,
			"field_set_key": "react_grid_pin",
			"page_size":     50,
		})

		boardName := fmt.Sprintf("%s's Pins", target.Username)
		return &models.PinterestPreviewResponse{
			URL:         target.CanonicalURL,
			BoardName:   boardName,
			BoardSlug:   target.Username,
			Username:    target.Username,
			PinCount:    len(pins),
			PreviewPins: pins,
		}, nil
	}

	return fetchPinterestPreviewViaHTMLScraping(client, target)
}

// FetchPinterestBoardInfo extracts board, section, single pin, or user preview information and sample pins from Pinterest.
func FetchPinterestBoardInfo(target PinterestTarget) (*models.PinterestPreviewResponse, error) {
	client, csrfToken, err := createPinterestSession()
	if err != nil {
		return nil, err
	}
	return fetchPinterestBoardInfoWithSession(client, csrfToken, target)
}



// FetchAllPinterestPins fetches all pins up to maxPins using bookmark pagination.
func FetchAllPinterestPins(ctx context.Context, target PinterestTarget, maxPins int) ([]models.PinterestPinItem, *models.PinterestPreviewResponse, error) {
	client, csrfToken, err := createPinterestSession()
	if err != nil {
		return nil, nil, err
	}

	preview, err := fetchPinterestBoardInfoWithSession(client, csrfToken, target)
	if err != nil {
		return nil, nil, err
	}

	allPins := append([]models.PinterestPinItem{}, preview.PreviewPins...)
	seenIDs := make(map[string]bool)
	for _, p := range allPins {
		seenIDs[p.ID] = true
	}

	// If single pin, image, or already satisfied
	if target.Type == "pin" || target.Type == "image" || (maxPins > 0 && len(allPins) >= maxPins) {
		if maxPins > 0 && len(allPins) > maxPins {
			allPins = allPins[:maxPins]
		}
		return allPins, preview, nil
	}

	var resourceName string
	var sourcePath string
	optionsMap := make(map[string]interface{})

	if target.Type == "board" {
		boardPath := fmt.Sprintf("/%s/%s/", target.Username, target.BoardSlug)
		boardDataJSON := fmt.Sprintf(`{"options":{"slug":"%s","username":"%s","field_set_key":"detailed"},"context":{}}`, target.BoardSlug, target.Username)
		wrapper, bErr := executePinterestResourceGet(client, csrfToken, "BoardResource", boardPath, boardDataJSON)
		if bErr == nil {
			var boardInfo rawPinterestBoardInfo
			_ = json.Unmarshal(wrapper.ResourceResponse.Data, &boardInfo)
			boardID := boardInfo.ID
			if boardID == "" {
				boardID = boardInfo.NodeID
			}

			resourceName = "BoardFeedResource"
			sourcePath = boardPath
			optionsMap["board_id"] = boardID
			optionsMap["field_set_key"] = "react_grid_pin"
			optionsMap["page_size"] = 50
		}
	} else if target.Type == "section" {
		boardPath := fmt.Sprintf("/%s/%s/", target.Username, target.BoardSlug)
		boardDataJSON := fmt.Sprintf(`{"options":{"slug":"%s","username":"%s","field_set_key":"detailed"},"context":{}}`, target.BoardSlug, target.Username)
		wrapper, bErr := executePinterestResourceGet(client, csrfToken, "BoardResource", boardPath, boardDataJSON)
		if bErr == nil {
			var boardInfo rawPinterestBoardInfo
			_ = json.Unmarshal(wrapper.ResourceResponse.Data, &boardInfo)
			boardID := boardInfo.ID
			if boardID == "" {
				boardID = boardInfo.NodeID
			}

			sectionsDataJSON := fmt.Sprintf(`{"options":{"board_id":"%s"},"context":{}}`, boardID)
			sectionsWrapper, sErr := executePinterestResourceGet(client, csrfToken, "BoardSectionsResource", boardPath, sectionsDataJSON)
			if sErr == nil {
				var sections []rawPinterestSectionInfo
				_ = json.Unmarshal(sectionsWrapper.ResourceResponse.Data, &sections)
				for _, s := range sections {
					if strings.EqualFold(s.Slug, target.SectionSlug) || strings.EqualFold(SanitizeDirectoryName(s.Title), target.SectionSlug) {
						resourceName = "BoardSectionPinsResource"
						sourcePath = fmt.Sprintf("/%s/%s/%s/", target.Username, target.BoardSlug, target.SectionSlug)
						optionsMap["section_id"] = s.ID
						optionsMap["field_set_key"] = "react_grid_pin"
						optionsMap["page_size"] = 50
						break
					}
				}
			}
		}
	} else if target.Type == "user" {
		resourceName = "UserPinsResource"
		sourcePath = fmt.Sprintf("/%s/", target.Username)
		optionsMap["username"] = target.Username
		optionsMap["field_set_key"] = "react_grid_pin"
		optionsMap["page_size"] = 50
	}

	if resourceName != "" {
		// Fetch first batch of pins using the same session, capturing both pins and next bookmark.
		// This replaces the old pattern that fired a redundant fetchPinsBatch just to get the bookmark,
		// discarding its pins — which caused the bookmark to be stale / from a different session.
		firstBatchPins, firstBookmark, _ := fetchPinsBatch(client, csrfToken, resourceName, sourcePath, optionsMap)
		for _, p := range firstBatchPins {
			if !seenIDs[p.ID] {
				seenIDs[p.ID] = true
				allPins = append(allPins, p)
				if maxPins > 0 && len(allPins) >= maxPins {
					break
				}
			}
		}
		bookmark := firstBookmark

		for bookmark != "" && bookmark != "-end-" {
			select {
			case <-ctx.Done():
				return allPins, preview, ctx.Err()
			default:
			}

			if maxPins > 0 && len(allPins) >= maxPins {
				break
			}

			pageOptions := make(map[string]interface{})
			for k, v := range optionsMap {
				pageOptions[k] = v
			}
			pageOptions["bookmarks"] = []string{bookmark}

			batchPins, nextBookmark, batchErr := fetchPinsBatch(client, csrfToken, resourceName, sourcePath, pageOptions)
			if batchErr != nil || len(batchPins) == 0 {
				break
			}

			for _, p := range batchPins {
				if !seenIDs[p.ID] {
					seenIDs[p.ID] = true
					allPins = append(allPins, p)
					if maxPins > 0 && len(allPins) >= maxPins {
						break
					}
				}
			}

			if nextBookmark == bookmark || nextBookmark == "" || nextBookmark == "-end-" {
				break
			}
			bookmark = nextBookmark
		}
	}

	if maxPins > 0 && len(allPins) > maxPins {
		allPins = allPins[:maxPins]
	}

	// ── HTML Supplement for boards/sections/users ──
	// Pinterest's unauthenticated Resource API caps results at ~17 items regardless of page_size.
	// The board HTML source contains all image URLs in the raw page, so we scrape it to
	// supplement any pins the API silently omitted. Pins already collected are skipped via seenHashes.
	if (target.Type == "board" || target.Type == "section" || target.Type == "user") &&
		(maxPins <= 0 || len(allPins) < maxPins) {
		canonicalURL := target.CanonicalURL
		if canonicalURL == "" {
			if target.Type == "board" {
				canonicalURL = fmt.Sprintf("https://www.pinterest.com/%s/%s/", target.Username, target.BoardSlug)
			} else if target.Type == "user" {
				canonicalURL = fmt.Sprintf("https://www.pinterest.com/%s/", target.Username)
			}
		}
		htmlPins := scrapeHTMLPinImages(client, canonicalURL, preview.BoardName, allPins, seenIDs)
		for _, p := range htmlPins {
			if !seenIDs[p.ID] {
				seenIDs[p.ID] = true
				allPins = append(allPins, p)
				if maxPins > 0 && len(allPins) >= maxPins {
					break
				}
			}
		}
	}

	if maxPins > 0 && len(allPins) > maxPins {
		allPins = allPins[:maxPins]
	}

	return allPins, preview, nil
}

// scrapeHTMLPinImages fetches the raw HTML for a Pinterest board/section URL and extracts any
// pinimg.com image URLs whose hash paths are not already covered by existing API pins.
// existingPins is used to pre-populate the seenHashes set from their imageURLs so we don't
// re-add images already fetched via the API (just at a different resolution in the URL).
func scrapeHTMLPinImages(client *http.Client, pageURL, boardName string, existingPins []models.PinterestPinItem, seenIDs map[string]bool) []models.PinterestPinItem {
	req, err := http.NewRequest("GET", pageURL, nil)
	if err != nil {
		return nil
	}
	req.Header.Set("User-Agent", defaultUserAgent)
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
	req.Header.Set("Accept-Language", "en-US,en;q=0.9")

	resp, err := client.Do(req)
	if err != nil || resp.StatusCode != http.StatusOK {
		if resp != nil {
			resp.Body.Close()
		}
		return nil
	}
	defer resp.Body.Close()

	bodyBytes, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil
	}
	html := string(bodyBytes)

	reHash := regexp.MustCompile(`https?://i\.pinimg\.com/(?:[0-9a-zA-Z_x]+)/([a-f0-9/]+\.(?:jpg|png|webp|gif))`)

	// Pre-populate seenHashes from API-collected pins so their image hash paths are excluded
	// from the HTML supplement (avoids treating the same image at a different CDN size as new).
	seenHashes := make(map[string]bool)
	for _, p := range existingPins {
		if m := reHash.FindStringSubmatch(p.ImageURL); len(m) > 1 {
			seenHashes[m[1]] = true
		}
		if m := reHash.FindStringSubmatch(p.ThumbnailURL); len(m) > 1 {
			seenHashes[m[1]] = true
		}
	}

	allImgMatches := reHash.FindAllStringSubmatch(html, -1)

	var pins []models.PinterestPinItem
	for _, m := range allImgMatches {
		if len(m) < 2 {
			continue
		}
		hashPath := m[1]
		rawURL := m[0]

		// Skip avatars/icons
		if strings.Contains(rawURL, "75x75_rs") || strings.Contains(rawURL, "30x30") ||
			strings.Contains(rawURL, "60x60") || strings.Contains(rawURL, "/avatars/") {
			continue
		}

		if seenHashes[hashPath] {
			continue
		}
		seenHashes[hashPath] = true

		// Generate a stable ID from the hash path so dedup with seenIDs works
		htmlPinID := "html_" + strings.ReplaceAll(hashPath, "/", "_")
		if seenIDs[htmlPinID] {
			continue
		}

		origURL := fmt.Sprintf("https://i.pinimg.com/originals/%s", hashPath)
		thumbURL := fmt.Sprintf("https://i.pinimg.com/236x/%s", hashPath)

		pins = append(pins, models.PinterestPinItem{
			ID:           htmlPinID,
			Title:        fmt.Sprintf("%s #%d", boardName, len(pins)+1),
			ImageURL:     origURL,
			ThumbnailURL: thumbURL,
		})
	}
	return pins
}


func fetchPinterestPreviewViaHTMLScraping(client *http.Client, target PinterestTarget) (*models.PinterestPreviewResponse, error) {
	req, err := http.NewRequest("GET", target.CanonicalURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", defaultUserAgent)
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")

	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("failed to reach Pinterest: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("Pinterest returned HTTP %d for URL %s", resp.StatusCode, target.CanonicalURL)
	}

	bodyBytes, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("failed to read Pinterest response: %w", err)
	}

	html := string(bodyBytes)
	boardName := target.BoardSlug
	if boardName == "" {
		boardName = "Pinterest Board"
	}
	reTitle := regexp.MustCompile(`<title[^>]*>([^<]+)</title>`)
	if titleMatch := reTitle.FindStringSubmatch(html); len(titleMatch) > 1 {
		rawTitle := strings.TrimSpace(titleMatch[1])
		rawTitle = strings.TrimSuffix(rawTitle, "| Pinterest")
		rawTitle = strings.TrimSuffix(rawTitle, "- Pinterest")
		if strings.TrimSpace(rawTitle) != "" {
			boardName = strings.TrimSpace(rawTitle)
		}
	}

	// Try extracting __PWS_DATA__ JSON
	rePWS := regexp.MustCompile(`<script id="__PWS_DATA__"[^>]*>([\s\S]*?)</script>`)
	if pwsMatch := rePWS.FindStringSubmatch(html); len(pwsMatch) > 1 {
		var pwsData map[string]interface{}
		if json.Unmarshal([]byte(pwsMatch[1]), &pwsData) == nil {
			if props, ok := pwsData["props"].(map[string]interface{}); ok {
				if initialData, ok := props["initialReduxState"].(map[string]interface{}); ok {
					if pinsMap, ok := initialData["pins"].(map[string]interface{}); ok {
						previewPins := make([]models.PinterestPinItem, 0, len(pinsMap))
						for _, rawPinObj := range pinsMap {
							if pinBytes, err := json.Marshal(rawPinObj); err == nil {
								if pin, ok := parsePinterestPinItem(pinBytes); ok {
									previewPins = append(previewPins, *pin)
								}
							}
						}
						if len(previewPins) > 0 {
							return &models.PinterestPreviewResponse{
								URL:         target.CanonicalURL,
								BoardName:   boardName,
								BoardSlug:   target.BoardSlug,
								Username:    target.Username,
								PinCount:    len(previewPins),
								PreviewPins: previewPins,
							}, nil
						}
					}
				}
			}
		}
	}

	previewPins := make([]models.PinterestPinItem, 0)
	reImg := regexp.MustCompile(`https://i\.pinimg\.com/(?:[0-9a-zA-Z_x]+)/([a-f0-9/]+\.(?:jpg|png|webp|gif))`)
	allImgMatches := reImg.FindAllStringSubmatch(html, -1)

	seenHashes := make(map[string]bool)
	for i, m := range allImgMatches {
		if len(m) > 1 && !seenHashes[m[1]] {
			// Skip avatar/icon paths
			if strings.Contains(m[0], "75x75_rs") || strings.Contains(m[0], "30x30") || strings.Contains(m[0], "60x60") {
				continue
			}
			seenHashes[m[1]] = true
			hashPath := m[1]
			origURL := fmt.Sprintf("https://i.pinimg.com/originals/%s", hashPath)
			thumbURL := fmt.Sprintf("https://i.pinimg.com/236x/%s", hashPath)

			previewPins = append(previewPins, models.PinterestPinItem{
				ID:           fmt.Sprintf("pin_%d", i+1),
				Title:        fmt.Sprintf("%s #%d", boardName, i+1),
				Description:  "",
				ImageURL:     origURL,
				ThumbnailURL: thumbURL,
			})
		}
	}

	if len(previewPins) == 0 {
		return nil, errors.New("could not find any public pins or images for this Pinterest URL. Please make sure the board is public.")
	}

	return &models.PinterestPreviewResponse{
		URL:         target.CanonicalURL,
		BoardName:   boardName,
		BoardSlug:   target.BoardSlug,
		Username:    target.Username,
		PinCount:    len(previewPins),
		PreviewPins: previewPins,
	}, nil
}

// GetOriginalImageURL rewrites a Pinterest pinimg URL to /originals/
func GetOriginalImageURL(imgURL string) string {
	re := regexp.MustCompile(`https?://i\.pinimg\.com/(?:[0-9]+x|[0-9a-zA-Z_]+)/`)
	if re.MatchString(imgURL) {
		return re.ReplaceAllString(imgURL, "https://i.pinimg.com/originals/")
	}
	return imgURL
}

// Get736xImageURL rewrites a Pinterest pinimg URL to /736x/
func Get736xImageURL(imgURL string) string {
	re := regexp.MustCompile(`https?://i\.pinimg\.com/(?:[0-9]+x|[0-9a-zA-Z_]+)/`)
	if re.MatchString(imgURL) {
		return re.ReplaceAllString(imgURL, "https://i.pinimg.com/736x/")
	}
	return imgURL
}

// DownloadPinterestMediaItem downloads the highest available resolution image or video with fallbacks.
func DownloadPinterestMediaItem(ctx context.Context, client *http.Client, rawURL, destFilePath string, preferOriginal bool) error {
	candidateURLs := make([]string, 0, 6)

	if strings.Contains(strings.ToLower(rawURL), ".mp4") || strings.Contains(rawURL, "/videos/") {
		candidateURLs = append(candidateURLs, rawURL)
	} else {
		if preferOriginal {
			orig := GetOriginalImageURL(rawURL)
			candidateURLs = append(candidateURLs, orig)

			// Try .png <-> .jpg swap for originals
			if strings.HasSuffix(strings.ToLower(orig), ".jpg") || strings.HasSuffix(strings.ToLower(orig), ".jpeg") {
				pngOrig := strings.TrimSuffix(orig, ".jpg")
				pngOrig = strings.TrimSuffix(pngOrig, ".jpeg") + ".png"
				candidateURLs = append(candidateURLs, pngOrig)
			} else if strings.HasSuffix(strings.ToLower(orig), ".png") {
				jpgOrig := strings.TrimSuffix(orig, ".png") + ".jpg"
				candidateURLs = append(candidateURLs, jpgOrig)
			}
		}

		h736 := Get736xImageURL(rawURL)
		if h736 != rawURL {
			candidateURLs = append(candidateURLs, h736)
		}

		candidateURLs = append(candidateURLs, rawURL)
	}

	var lastErr error
	for _, candidate := range candidateURLs {
		select {
		case <-ctx.Done():
			return ctx.Err()
		default:
		}

		req, err := http.NewRequestWithContext(ctx, "GET", candidate, nil)
		if err != nil {
			lastErr = err
			continue
		}
		req.Header.Set("User-Agent", defaultUserAgent)
		req.Header.Set("Referer", "https://www.pinterest.com/")
		req.Header.Set("Accept", "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8")

		resp, err := client.Do(req)
		if err != nil {
			lastErr = err
			continue
		}

		if resp.StatusCode == http.StatusOK {
			out, createErr := os.Create(destFilePath)
			if createErr != nil {
				resp.Body.Close()
				return createErr
			}

			_, copyErr := io.Copy(out, resp.Body)
			out.Close()
			resp.Body.Close()

			if copyErr == nil {
				return nil
			}
			lastErr = copyErr
		} else {
			resp.Body.Close()
			lastErr = fmt.Errorf("HTTP %d for URL %s", resp.StatusCode, candidate)
		}
	}

	if lastErr != nil {
		return fmt.Errorf("all image download candidates failed: %w", lastErr)
	}
	return errors.New("download failed with unknown error")
}

// GenerateMasonryCanvasBoard generates a 4-column masonry PureRef canvas board.
func GenerateMasonryCanvasBoard(boardID, boardName string, pins []models.PinterestDownloadedItem) models.CanvasBoard {
	const (
		columnCount   = 4
		columnWidth   = 360.0
		columnGap     = 32.0
		defaultHeight = 480.0
	)

	colHeights := make([]float64, columnCount)
	nodes := make([]models.CanvasNode, 0, len(pins))
	lockedFalse := false

	for _, pin := range pins {
		shortestCol := 0
		minHeight := colHeights[0]
		for i := 1; i < columnCount; i++ {
			if colHeights[i] < minHeight {
				minHeight = colHeights[i]
				shortestCol = i
			}
		}

		x := float64(shortestCol) * (columnWidth + columnGap)
		y := colHeights[shortestCol]

		nodeHeight := defaultHeight
		relPath := pin.RelativePath

		node := models.CanvasNode{
			ID:           RandomShortUUID(),
			Type:         "image",
			RelativePath: &relPath,
			X:            x,
			Y:            y,
			Width:        columnWidth,
			Height:       nodeHeight,
			ZIndex:       len(nodes) + 1,
			Locked:       &lockedFalse,
		}
		nodes = append(nodes, node)

		colHeights[shortestCol] += nodeHeight + columnGap
	}

	nowISO := time.Now().Format(time.RFC3339)

	return models.CanvasBoard{
		ID:        boardID,
		Name:      boardName,
		CreatedAt: nowISO,
		UpdatedAt: nowISO,
		Nodes:     nodes,
		Groups:    []models.CanvasGroup{},
		Viewport: models.CanvasViewport{
			X:    0,
			Y:    0,
			Zoom: 0.65,
		},
	}
}

func extractPinTitle(desc string) string {
	cleaned := strings.TrimSpace(desc)
	if cleaned == "" {
		return "Untitled Pin"
	}
	lines := strings.Split(cleaned, "\n")
	firstLine := strings.TrimSpace(lines[0])
	if len(firstLine) > 60 {
		return firstLine[:60] + "..."
	}
	if firstLine != "" {
		return firstLine
	}
	return "Untitled Pin"
}

func CleanFileName(name string) string {
	reg := regexp.MustCompile(`[^a-zA-Z0-9._-]+`)
	cleaned := reg.ReplaceAllString(name, "_")
	cleaned = strings.Trim(cleaned, "_.")
	if cleaned == "" {
		return "pin_image"
	}
	if len(cleaned) > 80 {
		cleaned = cleaned[:80]
	}
	return cleaned
}

func guessExtensionFromURL(rawURL string) string {
	lower := strings.ToLower(rawURL)
	if strings.Contains(lower, ".png") {
		return ".png"
	}
	if strings.Contains(lower, ".webp") {
		return ".webp"
	}
	if strings.Contains(lower, ".gif") {
		return ".gif"
	}
	if strings.Contains(lower, ".mp4") {
		return ".mp4"
	}
	return ".jpg"
}

func sanitizeMediaFilename(name string) string {
	return CleanFileName(name)
}

