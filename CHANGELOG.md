# Changelog

All notable changes to Personal OS are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.4.0] - 2026-08-10

### Added

- Drag-and-drop reordering for projects in the sidebar
- Drag-and-drop reordering for Gantt work items and separators
- Resource name autocomplete when editing work items
- `position` column on projects with migration and cloud sync support

### Changed

- Projects list now orders by `position` instead of `created_at`
- Gantt resource column is center-aligned; comment tooltips wrap long text
- Cloud writes use non-blocking `mirrorToCloud` so local saves succeed even when remote is unreachable

## [1.3.0] - 2026-07-30

### Added

- Note pinning
- PDF export dialog with per-export footer and date override
- Embedded Inter and JetBrains Mono fonts in note editor and PDF export
- Privacy mode toggle on the note list
- Custom thin scrollbar styling

### Changed

- Scrollbar CSS moved out of `App.css` into its own file
- Work log entry dates show the weekday
- Save link dialog wraps long title/domain text to prevent overflow

## [1.2.0] - 2026

### Added

- Note export (Markdown and PDF)
- Delete confirmation dialog and icons for note export menu

## [1.1.0] - 2026

### Added

- Syntax highlighting and select-to-todo in note preview
- Synced scroll position between note edit/preview panes
- Font size controls for the note editor (persisted across modes)

### Fixed

- Todo drag-and-drop reordering

## [1.0.0] - 2026

Initial release.

[1.4.0]: https://github.com/im4aLL/personal-os/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/im4aLL/personal-os/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/im4aLL/personal-os/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/im4aLL/personal-os/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/im4aLL/personal-os/releases/tag/v1.0.0
