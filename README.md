# Correos Arg

Simple landing/email bundle for the Correos Arg initiative. Includes the Abril collection plus older months and supporting styles/scripts.

## Structure

- `Abril/` – current month pages, JS, and assets.
- `Marzo/` – previous month content.
- `Proyectos Aparte/` – standalone campaigns (e.g., `8M` and `asociados`).
- `css/` – shared styles referenced by templates at the repo root.
- `index.html` – high-level entry page (currently at the repo root).

## Getting started

1. Open the appropriate month folder (`Abril/`, `Marzo/`, etc.).
2. Edit the HTML in the `mail-abril/` or other subfolders as needed.
3. Serve locally with a simple HTTP server (`python -m http.server` or similar) if you need to preview assets.

## Notes

- All `assets/` directories are ignored via `.gitignore` to keep large media out of version control.
- Keep inline styles/components consistent with the existing templates in each month folder.
