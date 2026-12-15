// Package overlay shows the end-of-episode alert: the room logo and a speech
// bubble in a corner of the screen, on top of the game, without taking focus.
package overlay

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/gif"
	_ "image/jpeg"
	_ "image/png"
	"math"
	"os"
	"path/filepath"
	"sync"
	"time"

	xdraw "golang.org/x/image/draw"
	"golang.org/x/image/font"
	"golang.org/x/image/font/gofont/gobold"
	"golang.org/x/image/font/gofont/goregular"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/math/fixed"
	"golang.org/x/image/vector"
	_ "golang.org/x/image/webp"
)

// Alert describes one alert to show.
type Alert struct {
	Logo     []byte // PNG, JPEG, GIF or WebP file contents
	Title    string
	Subtitle string
	Duration time.Duration
}

type frame struct {
	img   *image.RGBA
	delay time.Duration
}

const maxGIFFrames = 400

var (
	inkColor  = color.RGBA{0x1d, 0x1b, 0x22, 0xff}
	subColor  = color.RGBA{0x5a, 0x56, 0x63, 0xff}
	paperFill = color.RGBA{0xff, 0xff, 0xff, 0xff}
)

// decodeLogo decodes an image (animated GIFs included) and scales every frame
// to fit in maxW x maxH, keeping the aspect ratio.
func decodeLogo(data []byte, maxW, maxH int) ([]frame, error) {
	if len(data) >= 6 && string(data[:3]) == "GIF" {
		return decodeGIF(data, maxW, maxH)
	}
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	return []frame{{img: scaleTo(img, maxW, maxH, xdraw.CatmullRom)}}, nil
}

func decodeGIF(data []byte, maxW, maxH int) ([]frame, error) {
	g, err := gif.DecodeAll(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	if len(g.Image) == 0 {
		return nil, fmt.Errorf("gif has no frames")
	}
	bounds := image.Rect(0, 0, g.Config.Width, g.Config.Height)
	if bounds.Empty() {
		bounds = g.Image[0].Bounds()
	}
	canvas := image.NewRGBA(bounds)
	var frames []frame
	for i, pm := range g.Image {
		if i >= maxGIFFrames {
			break
		}
		var disposal byte
		if i < len(g.Disposal) {
			disposal = g.Disposal[i]
		}
		var saved *image.RGBA
		if disposal == gif.DisposalPrevious {
			saved = cloneRGBA(canvas)
		}
		draw.Draw(canvas, pm.Bounds(), pm, pm.Bounds().Min, draw.Over)

		delay := 100 * time.Millisecond
		if i < len(g.Delay) && g.Delay[i] >= 2 {
			delay = time.Duration(g.Delay[i]) * 10 * time.Millisecond
		}
		frames = append(frames, frame{img: scaleTo(canvas, maxW, maxH, xdraw.ApproxBiLinear), delay: delay})

		switch disposal {
		case gif.DisposalBackground:
			draw.Draw(canvas, pm.Bounds(), image.Transparent, image.Point{}, draw.Src)
		case gif.DisposalPrevious:
			canvas = saved
		}
	}
	return frames, nil
}

func scaleTo(src image.Image, maxW, maxH int, interp xdraw.Interpolator) *image.RGBA {
	sb := src.Bounds()
	sw, sh := sb.Dx(), sb.Dy()
	if sw == 0 || sh == 0 {
		return image.NewRGBA(image.Rect(0, 0, 1, 1))
	}
	h := maxH
	w := sw * h / sh
	if w > maxW {
		w = maxW
		h = sh * w / sw
	}
	w, h = max(w, 1), max(h, 1)
	dst := image.NewRGBA(image.Rect(0, 0, w, h))
	interp.Scale(dst, dst.Bounds(), src, sb, xdraw.Src, nil)
	return dst
}

func cloneRGBA(src *image.RGBA) *image.RGBA {
	dst := image.NewRGBA(src.Bounds())
	copy(dst.Pix, src.Pix)
	return dst
}

// --- speech bubble -------------------------------------------------------

var (
	fontOnce          sync.Once
	boldFont, regFont *opentype.Font
)

// loadFonts prefers Segoe UI (present on every Windows install) and falls
// back to the Go fonts embedded in the binary.
func loadFonts() {
	fontOnce.Do(func() {
		dir := filepath.Join(os.Getenv("WINDIR"), "Fonts")
		boldFont = parseFont(filepath.Join(dir, "segoeuib.ttf"), gobold.TTF)
		regFont = parseFont(filepath.Join(dir, "segoeui.ttf"), goregular.TTF)
	})
}

func parseFont(path string, fallback []byte) *opentype.Font {
	if data, err := os.ReadFile(path); err == nil {
		if f, err := opentype.Parse(data); err == nil {
			return f
		}
	}
	f, _ := opentype.Parse(fallback)
	return f
}

func newFace(f *opentype.Font, px float64) font.Face {
	face, err := opentype.NewFace(f, &opentype.FaceOptions{Size: px, DPI: 72, Hinting: font.HintingFull})
	if err != nil {
		return nil
	}
	return face
}

// renderBubble draws a white speech bubble with a tail on its left side,
// pointing at the logo.
func renderBubble(title, subtitle string, scale float64) *image.RGBA {
	loadFonts()
	titleFace := newFace(boldFont, 24*scale)
	subFace := newFace(regFont, 16*scale)
	defer titleFace.Close()
	defer subFace.Close()

	s := func(v float64) float64 { return v * scale }
	padX, padY, gap := s(18), s(12), s(2)
	tail := s(16)
	border := math.Max(2, s(3))

	tm, sm := titleFace.Metrics(), subFace.Metrics()
	titleH := float64(tm.Ascent+tm.Descent) / 64
	subH := 0.0
	if subtitle != "" {
		subH = float64(sm.Ascent+sm.Descent)/64 + gap
	}
	textW := float64(font.MeasureString(titleFace, title)) / 64
	if subtitle != "" {
		textW = math.Max(textW, float64(font.MeasureString(subFace, subtitle))/64)
	}

	bodyW := math.Ceil(textW + 2*padX)
	bodyH := math.Ceil(titleH + subH + 2*padY)
	w := int(math.Ceil(bodyW + tail + 2*border))
	h := int(math.Ceil(bodyH + 2*border))

	img := image.NewRGBA(image.Rect(0, 0, w, h))
	radius := math.Min(s(16), bodyH/2)
	bx, by := tail+border, border // body origin
	tailY := by + bodyH*0.62

	shape := func(grow float64, c color.RGBA) {
		r := vector.NewRasterizer(w, h)
		roundedRect(r, bx-grow, by-grow, bodyW+2*grow, bodyH+2*grow, radius+grow)
		r.MoveTo(float32(bx+s(2)), float32(tailY-s(11)-grow))
		r.LineTo(float32(border-grow*0.4), float32(tailY+s(12)+grow*0.6))
		r.LineTo(float32(bx+s(2)), float32(tailY+s(5)+grow))
		r.ClosePath()
		r.Draw(img, img.Bounds(), image.NewUniform(c), image.Point{})
	}
	shape(border, inkColor)
	shape(0, paperFill)

	d := font.Drawer{Dst: img, Src: image.NewUniform(inkColor), Face: titleFace}
	d.Dot = fixed.P(int(bx+padX), int(by+padY)+tm.Ascent.Ceil())
	d.DrawString(title)
	if subtitle != "" {
		d = font.Drawer{Dst: img, Src: image.NewUniform(subColor), Face: subFace}
		d.Dot = fixed.P(int(bx+padX), int(by+padY+titleH+gap)+sm.Ascent.Ceil())
		d.DrawString(subtitle)
	}
	return img
}

// roundedRect adds a rounded rectangle path (cubic Bézier corners) to r.
func roundedRect(r *vector.Rasterizer, x, y, w, h, rad float64) {
	const k = 0.5523 // control point distance for a quarter circle
	c := rad * k
	f := func(v float64) float32 { return float32(v) }
	r.MoveTo(f(x+rad), f(y))
	r.LineTo(f(x+w-rad), f(y))
	r.CubeTo(f(x+w-rad+c), f(y), f(x+w), f(y+rad-c), f(x+w), f(y+rad))
	r.LineTo(f(x+w), f(y+h-rad))
	r.CubeTo(f(x+w), f(y+h-rad+c), f(x+w-rad+c), f(y+h), f(x+w-rad), f(y+h))
	r.LineTo(f(x+rad), f(y+h))
	r.CubeTo(f(x+rad-c), f(y+h), f(x), f(y+h-rad+c), f(x), f(y+h-rad))
	r.LineTo(f(x), f(y+rad))
	r.CubeTo(f(x), f(y+rad-c), f(x+rad-c), f(y), f(x+rad), f(y))
	r.ClosePath()
}

// --- scene ----------------------------------------------------------------

// scene is everything needed to draw one frame of the alert.
type scene struct {
	frames  []frame
	total   time.Duration // sum of frame delays (animated logos)
	bubble  *image.RGBA
	canvas  *image.RGBA
	logoPos image.Point
	bubPos  image.Point
}

func buildScene(a Alert, fallbackLogo []byte, scale float64) (*scene, error) {
	logoMax := int(170 * scale)
	frames, err := decodeLogo(a.Logo, int(260*scale), logoMax)
	if err != nil || len(frames) == 0 {
		frames, err = decodeLogo(fallbackLogo, int(260*scale), logoMax)
		if err != nil {
			return nil, err
		}
	}
	sc := &scene{frames: frames}
	for _, f := range frames {
		sc.total += f.delay
	}

	lw, lh := frames[0].img.Bounds().Dx(), frames[0].img.Bounds().Dy()
	pad := int(12 * scale) // room for the floating motion
	sc.logoPos = image.Pt(0, pad)
	w, h := lw, lh+pad
	if a.Title != "" {
		sc.bubble = renderBubble(a.Title, a.Subtitle, scale)
		bw, bh := sc.bubble.Bounds().Dx(), sc.bubble.Bounds().Dy()
		sc.bubPos = image.Pt(lw-int(6*scale), pad+max(0, int(float64(lh)*0.42)-bh/2))
		w = max(w, sc.bubPos.X+bw)
		h = max(h, sc.bubPos.Y+bh)
	}
	sc.canvas = image.NewRGBA(image.Rect(0, 0, w, h))
	return sc, nil
}

// frameAt returns the logo frame index for time t.
func (sc *scene) frameAt(t time.Duration) int {
	if len(sc.frames) < 2 || sc.total <= 0 {
		return 0
	}
	t %= sc.total
	for i, f := range sc.frames {
		if t < f.delay {
			return i
		}
		t -= f.delay
	}
	return len(sc.frames) - 1
}

// draw renders logo frame i and the bubble (with opacity bubbleAlpha 0..255)
// into sc.canvas.
func (sc *scene) draw(i int, bubbleAlpha uint8) {
	draw.Draw(sc.canvas, sc.canvas.Bounds(), image.Transparent, image.Point{}, draw.Src)
	logo := sc.frames[i].img
	draw.Draw(sc.canvas, logo.Bounds().Add(sc.logoPos), logo, image.Point{}, draw.Over)
	if sc.bubble != nil && bubbleAlpha > 0 {
		r := sc.bubble.Bounds().Add(sc.bubPos)
		draw.DrawMask(sc.canvas, r, sc.bubble, image.Point{}, image.NewUniform(color.Alpha{A: bubbleAlpha}), image.Point{}, draw.Over)
	}
}

// --- easing -----------------------------------------------------------------

func clamp01(v float64) float64 { return math.Max(0, math.Min(1, v)) }

func easeOutBack(t float64) float64 {
	const c1 = 1.70158
	const c3 = c1 + 1
	return 1 + c3*math.Pow(t-1, 3) + c1*math.Pow(t-1, 2)
}

func easeInCubic(t float64) float64 { return t * t * t }

// motion returns, for time t of an alert lasting d, how far below its resting
// place the window is (0..1 of its travel), a floating offset in pixels at
// scale 1, the window opacity and the bubble opacity.
func motion(t, d time.Duration) (drop, float, alpha, bubble float64) {
	const enter, exit = 550 * time.Millisecond, 420 * time.Millisecond
	switch {
	case t < enter:
		p := float64(t) / float64(enter)
		drop = 1 - easeOutBack(p)
		alpha = clamp01(p * 3)
	case t > d-exit:
		p := clamp01(float64(t-(d-exit)) / float64(exit))
		drop = easeInCubic(p)
		alpha = 1 - clamp01((p-0.4)/0.6)
	default:
		alpha = 1
	}
	if t > enter {
		float = math.Sin(float64(t-enter)/float64(time.Second)*math.Pi*1.4) * 6
	}
	bubble = clamp01(float64(t-380*time.Millisecond) / float64(220*time.Millisecond))
	if t > d-exit {
		bubble = math.Min(bubble, 1-clamp01(float64(t-(d-exit))/float64(180*time.Millisecond)))
	}
	return
}
