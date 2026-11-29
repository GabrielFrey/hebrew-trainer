# Biti icon concepts

Three candidates drawn from the existing robot (cream face, navy ears, amber antenna, same smile). Portrait is the icon wired into the app. The files in this folder stay as the previews. The 1024 files are opaque squares with square corners. iOS applies the mask.

| Concept | File | Idea |
| --- | --- | --- |
| 1 Portrait | `portrait-1024.png` | The whole robot on indigo `#184A82`. |
| 2 Face | `face-1024.png` | Head, ears, and antenna only, on sand `#F5F7FB`. |
| 3 Mark | `mark-1024.png` | One navy shape on teal `#0C5F58`, the small-size silhouette. |

`home-screen.png` shows each concept at 60 pt on a home screen, then at 40 pt and 29 pt, plus a dark variant, a grayscale tinted asset, a tinted preview, and Android circle and squircle masks.

Dark and tinted 1024s sit beside the defaults (`*-dark-1024.png`, `*-tinted-1024.png`). A Hebrew letter was left off: it does not survive at 29 pt.

`render_concepts.py` redraws these from the mascot geometry. It is not `scripts/generate-icons.mjs`.
