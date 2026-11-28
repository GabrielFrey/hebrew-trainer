# Pending external imports

`scripts/import_external_lexicon.py` writes cleaned rows here only when asked (`--kaikki` or `--download`). The `out/` directory is gitignored.

Every row is `review_status: pending`. The app does not read this directory. A native speaker has to accept a row before it can be copied into `curriculum.json` or `published.json`.

Dicta and MILA are not fetched. See `docs/data-licenses.md`.
