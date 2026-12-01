package routes

import (
	"encoding/base64"
	"image"
	"image/png"
	"math/rand"
	"os"
	"testing"
)

func encodeB64(b []byte) string {
	return base64.StdEncoding.EncodeToString(b)
}

// writeNoisePNG writes an incompressible PNG so it is realistically large.
func writeNoisePNG(t testing.TB, path string, w, h int) {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	rng := rand.New(rand.NewSource(1))
	_, _ = rng.Read(img.Pix)
	for i := 3; i < len(img.Pix); i += 4 {
		img.Pix[i] = 0xFF
	}
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if err := png.Encode(f, img); err != nil {
		t.Fatal(err)
	}
}
