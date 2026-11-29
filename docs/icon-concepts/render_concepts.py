"""Preview boards for three Biti icon concepts. Draws the existing mascot geometry.

Does not write app.json and is not scripts/generate-icons.mjs.
"""

import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
NAVY = (10, 22, 40)
OUTLINE = (20, 32, 51)
CREAM = (246, 240, 228)
CHEEK = (232, 196, 176)
INK = (20, 32, 51)
AMBER = (180, 83, 9)
WHITE = (255, 255, 255)
INDIGO = (24, 74, 130)
TEAL = (12, 95, 88)
SAND = (245, 247, 251)
DARK_BG = (16, 24, 32)
FONT = "/usr/share/fonts/truetype/macos/Inter-Medium.ttf"
FONT_BOLD = "/usr/share/fonts/truetype/macos/Inter-Bold.ttf"

# viewBox bounds that include the antenna, ears, arms, and body
FULL = (14.5, 12.5, 105.5, 103.5)
FACE = (14.5, 12.5, 105.5, 90.5)


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(FONT_BOLD if bold else FONT, size)


def quad(p0, p1, p2, steps: int = 28):
    points = []
    for i in range(steps + 1):
        t = i / steps
        u = 1 - t
        points.append((u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]))
    return points


class Stage:
    def __init__(self, size: int, background, supersample: int = 4, alpha: bool = False):
        self.size = size
        self.ss = supersample
        self.background = background
        mode = "RGBA" if alpha else "RGB"
        fill = (0, 0, 0, 0) if alpha and background is None else background
        self.image = Image.new(mode, (size * supersample, size * supersample), fill)
        self.draw = ImageDraw.Draw(self.image)
        self.scale = 1.0
        self.origin = (0.0, 0.0)

    def fit(self, bounds, margin: float):
        x0, y0, x1, y1 = bounds
        avail = self.size - 2 * margin
        self.scale = avail / max(x1 - x0, y1 - y0)
        self.origin = ((self.size - (x1 - x0) * self.scale) / 2 - x0 * self.scale, (self.size - (y1 - y0) * self.scale) / 2 - y0 * self.scale)

    def xy(self, x: float, y: float) -> tuple[float, float]:
        return ((x * self.scale + self.origin[0]) * self.ss, (y * self.scale + self.origin[1]) * self.ss)

    def circle(self, cx, cy, r, fill):
        x, y = self.xy(cx, cy)
        rr = r * self.scale * self.ss
        self.draw.ellipse((x - rr, y - rr, x + rr, y + rr), fill=fill)

    def ellipse(self, cx, cy, rx, ry, fill):
        x, y = self.xy(cx, cy)
        self.draw.ellipse((x - rx * self.scale * self.ss, y - ry * self.scale * self.ss, x + rx * self.scale * self.ss, y + ry * self.scale * self.ss), fill=fill)

    def stroke(self, points, width, fill):
        """Round stamp along the path so a curve does not grow square joints."""
        radius = max(1.5, width * self.scale * self.ss / 2)
        pixels = [self.xy(x, y) for x, y in points]
        for (x0, y0), (x1, y1) in zip(pixels, pixels[1:]):
            dist = ((x1 - x0) ** 2 + (y1 - y0) ** 2) ** 0.5
            steps = max(1, int(dist / max(1.0, radius * 0.3)))
            for i in range(steps + 1):
                t = i / steps
                x = x0 + (x1 - x0) * t
                y = y0 + (y1 - y0) * t
                self.draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=fill)

    def finish(self) -> Image.Image:
        return self.image.resize((self.size, self.size), Image.Resampling.LANCZOS)


def paint(stage: Stage, kind: str, ink: str = "color"):
    """ink is color, silhouette, or inverse (cream shape on a dark field)."""
    if ink == "color":
        cream, navy, outline, cheek, eye, pupil, smile, ball, ball_edge = CREAM, NAVY, OUTLINE, CHEEK, WHITE, INK, INK, AMBER, OUTLINE
    elif ink == "silhouette":
        cream, navy, outline, cheek, eye, pupil, smile, ball, ball_edge = NAVY, NAVY, NAVY, NAVY, CREAM, NAVY, CREAM, NAVY, NAVY
    else:
        cream, navy, outline, cheek, eye, pupil, smile, ball, ball_edge = CREAM, CREAM, CREAM, CREAM, NAVY, CREAM, NAVY, CREAM, CREAM

    stage.circle(28, 58, 12.4, cream)
    stage.circle(92, 58, 12.4, cream)
    if ink == "color":
        stage.circle(28, 58, 10.6, navy)
        stage.circle(92, 58, 10.6, navy)
        stage.circle(28, 58, 4.4, (26, 44, 68))
        stage.circle(92, 58, 4.4, (26, 44, 68))
    if kind == "full":
        stage.ellipse(60, 90.5, 20, 12.2, outline)
        stage.ellipse(60, 90.5, 17.8, 10.4, cream if ink != "silhouette" else navy)
        stage.stroke(quad((42, 84), (32, 93), (40, 101)), 10.4, navy if ink != "inverse" else CREAM)
        stage.stroke(quad((78, 84), (88, 93), (80, 101)), 10.4, navy if ink != "inverse" else CREAM)
    stage.circle(60, 58, 31.2, outline)
    stage.circle(60, 58, 28.6, cream)
    if ink == "color":
        stage.ellipse(41, 68.5, 6.4, 3.8, cheek)
        stage.ellipse(79, 68.5, 6.4, 3.8, cheek)
    stick = navy if ink != "inverse" else CREAM
    stage.stroke([(60, 29.5), (60, 19.5)], 4.6, stick)
    if ink == "color":
        stage.circle(60, 18.8, 6.2, ball_edge)
        stage.circle(60, 18.8, 4.6, ball)
    else:
        stage.circle(60, 18.8, 5.4, ball)
    stage.circle(45.5, 55, 12.4, outline if ink == "color" else (CREAM if ink == "inverse" else NAVY))
    stage.circle(74.5, 55, 12.4, outline if ink == "color" else (CREAM if ink == "inverse" else NAVY))
    stage.circle(45.5, 55, 9.7, eye)
    stage.circle(74.5, 55, 9.7, eye)
    stage.circle(46.9, 56.3, 7.3, pupil)
    stage.circle(75.9, 56.3, 7.3, pupil)
    if ink == "color":
        stage.circle(49.3, 53.7, 2.7, WHITE)
        stage.circle(78.3, 53.7, 2.7, WHITE)
    stage.stroke(quad((46, 72), (60, 85), (74, 72)), 4.6, smile)


def render_icon(size: int, kind: str, background, ink: str = "color", margin_ratio: float = 0.12, alpha: bool = False) -> Image.Image:
    stage = Stage(size, None if alpha else background, alpha=alpha)
    stage.fit(FULL if kind == "full" else FACE, size * margin_ratio)
    paint(stage, kind, ink)
    return stage.finish()


def export_app_assets() -> None:
    """Write the Portrait concept into the Expo asset slots. Leaves the preview board alone."""
    assets = HERE.parents[1] / "apps" / "mobile" / "assets"
    icon = render_icon(1024, "full", INDIGO, "color", 0.11)
    icon.save(assets / "icon.png", "PNG")
    render_icon(1024, "full", DARK_BG, "color", 0.11).save(assets / "icon-dark.png", "PNG")
    grayscale(icon).save(assets / "icon-tinted.png", "PNG")
    # Android keeps the robot inside the 66dp safe zone of the 108dp adaptive layer.
    render_icon(1024, "full", None, "color", 0.20, alpha=True).save(assets / "adaptive-foreground.png", "PNG")
    render_icon(1024, "full", None, "color", 0.12, alpha=True).save(assets / "splash.png", "PNG")
    render_icon(48, "full", INDIGO, "color", 0.11).save(assets / "favicon.png", "PNG")


def grayscale(image: Image.Image) -> Image.Image:
    return image.convert("L").convert("RGB")


def tinted_preview(image: Image.Image, tint=INDIGO) -> Image.Image:
    gray = image.convert("L")
    wash = Image.new("RGB", image.size, tint)
    # Light pixels take the tint; dark pixels stay near black, matching a system tint.
    return Image.composite(wash, Image.new("RGB", image.size, (12, 16, 24)), gray)


def mask(image: Image.Image, shape: str) -> Image.Image:
    size = image.size[0]
    cover = Image.new("RGB", (size, size), (232, 236, 242))
    plate = image.resize((int(size * 0.86), int(size * 0.86)), Image.Resampling.LANCZOS)
    x = (size - plate.size[0]) // 2
    cover.paste(plate, (x, x))
    alpha = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(alpha)
    inset = int(size * 0.04)
    box = (inset, inset, size - inset, size - inset)
    if shape == "circle":
        draw.ellipse(box, fill=255)
    else:
        draw.rounded_rectangle(box, radius=int(size * 0.22), fill=255)
    out = Image.new("RGB", (size, size), (232, 236, 242))
    out.paste(cover, mask=alpha)
    return out


def rounded(image: Image.Image, radius: int) -> Image.Image:
    work = image.convert("RGBA")
    alpha = Image.new("L", work.size, 0)
    ImageDraw.Draw(alpha).rounded_rectangle((0, 0, work.size[0] - 1, work.size[1] - 1), radius=radius, fill=255)
    work.putalpha(alpha)
    return work


def wallpaper(size: tuple[int, int]) -> Image.Image:
    width, height = size
    image = Image.new("RGB", size)
    top = (214, 226, 240)
    bottom = (168, 188, 214)
    pixels = image.load()
    for y in range(height):
        t = y / max(1, height - 1)
        pixels_row = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
        for x in range(width):
            pixels[x, y] = pixels_row
    return image.filter(ImageFilter.GaussianBlur(0.4))


def placeholder(size: int, fill) -> Image.Image:
    image = Image.new("RGB", (size, size), fill)
    return rounded(image, int(size * 0.22))


def paste(board: Image.Image, image: Image.Image, xy: tuple[int, int]):
    board.paste(image, xy, image if image.mode == "RGBA" else None)


def build():
    masters = {
        "portrait": render_icon(1024, "full", INDIGO, "color", 0.11),
        "face": render_icon(1024, "face", SAND, "color", 0.1),
        "mark": render_icon(1024, "full", TEAL, "silhouette", 0.12),
    }
    darks = {
        "portrait": render_icon(1024, "full", DARK_BG, "color", 0.11),
        "face": render_icon(1024, "face", DARK_BG, "color", 0.1),
        "mark": render_icon(1024, "full", DARK_BG, "inverse", 0.12),
    }
    for name, image in masters.items():
        image.save(HERE / f"{name}-1024.png", "PNG")
        darks[name].save(HERE / f"{name}-dark-1024.png", "PNG")
        grayscale(image).save(HERE / f"{name}-tinted-1024.png", "PNG")

    # Home-screen board. 60pt icons are drawn at 180px (3x). 40pt at 120px. 29pt at 87px.
    board_w, board_h = 1680, 2140
    board = Image.new("RGB", (board_w, board_h), (248, 250, 252))
    draw = ImageDraw.Draw(board)
    draw.text((64, 36), "Biti icon concepts", font=font(44, True), fill=NAVY)
    draw.text((64, 92), "Home screen at 60 pt, then Spotlight 40 pt and Settings 29 pt. iOS masks the square; corners are not baked in.", font=font(22), fill=(36, 50, 68))

    columns = [
        ("portrait", "1  Portrait", "Full robot on indigo"),
        ("face", "2  Face", "Head only, on sand"),
        ("mark", "3  Mark", "One navy shape on teal"),
    ]
    icon60 = 180
    for index, (key, title, subtitle) in enumerate(columns):
        left = 48 + index * 548
        draw.text((left, 150), title, font=font(28, True), fill=NAVY)
        draw.text((left, 188), subtitle, font=font(20), fill=(36, 50, 68))
        screen = wallpaper((500, 760))
        screen_draw = ImageDraw.Draw(screen)
        # other apps sit beside Biti so the silhouette can be compared
        slots = [(28, 150), (208, 150), (388, 150), (28, 360), (208, 360), (388, 360)]
        colors = [(255, 255, 255), (210, 214, 220), (186, 196, 210), (255, 255, 255), (196, 204, 214)]
        biti = rounded(masters[key].resize((icon60, icon60), Image.Resampling.LANCZOS), 40)
        for slot, color in zip(slots, colors):
            paste(screen, placeholder(icon60, color), slot)
        paste(screen, biti, slots[0])
        screen_draw.text((28, 338), "Biti", font=font(18), fill=NAVY)
        framed = rounded(screen, 36)
        paste(board, framed, (left, 240))
        draw.text((left, 1020), "60 pt on the home screen", font=font(18), fill=(36, 50, 68))

        smalls = [(icon60, "60 pt"), (120, "40 pt"), (87, "29 pt")]
        x = left
        for px, label in smalls:
            tile = rounded(masters[key].resize((px, px), Image.Resampling.LANCZOS), max(8, int(px * 0.22)))
            paste(board, tile, (x, 1070 + icon60 - px))
            draw.text((x, 1070 + icon60 + 10), label, font=font(16), fill=(36, 50, 68))
            x += px + 36

        draw.text((left, 1360), "Dark", font=font(16), fill=(36, 50, 68))
        draw.text((left + 150, 1360), "Tinted asset", font=font(16), fill=(36, 50, 68))
        draw.text((left + 300, 1360), "Tinted on device", font=font(16), fill=(36, 50, 68))
        variants = [
            darks[key],
            grayscale(masters[key]),
            tinted_preview(masters[key]),
        ]
        for offset, image in enumerate(variants):
            tile = rounded(image.resize((112, 112), Image.Resampling.LANCZOS), 26)
            paste(board, tile, (left + offset * 150, 1390))

        draw.text((left, 1548), "Android adaptive", font=font(16), fill=(36, 50, 68))
        circle = mask(masters[key].resize((200, 200), Image.Resampling.LANCZOS), "circle").resize((120, 120), Image.Resampling.LANCZOS)
        squircle = mask(masters[key].resize((200, 200), Image.Resampling.LANCZOS), "squircle").resize((120, 120), Image.Resampling.LANCZOS)
        paste(board, circle, (left, 1584))
        paste(board, squircle, (left + 150, 1584))
        draw.text((left, 1716), "Circle", font=font(16), fill=(36, 50, 68))
        draw.text((left + 150, 1716), "Squircle", font=font(16), fill=(36, 50, 68))

    draw.text((48, 1788), "Nothing here is wired into the app. The 1024 squares have no transparency and no pre-rounded corners.", font=font(20), fill=(36, 50, 68))
    draw.text((48, 1828), "Palette only: indigo #184A82, sand #F5F7FB, teal #0C5F58, navy #0A1628, cream #F6F0E4, amber antenna.", font=font(20), fill=(36, 50, 68))
    board.save(HERE / "home-screen.png", "PNG")
    print("wrote", HERE)


if __name__ == "__main__":
    if "--app" in sys.argv:
        export_app_assets()
        print("wrote app assets")
    else:
        build()
