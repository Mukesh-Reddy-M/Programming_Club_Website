# Admin portal

| Prompt item | Changes and principal files |
|---|---|
| 1 | Admin login, throttling, eight-hour server sessions, guarded previews, CSRF, logout and expiry handling. admin_security.py, server.py, admin-login.html, login-ui.js, admin-session.js |
| 2–3 | Child-process resource limits, minimal environment, Linux bubblewrap detection, threaded requests, bounded judge concurrency, WAL and early exit on timeout. judge_exec.py, server.py, challenges.py |
| 4–5 | Publish requirements, field lengths, date checks, field highlighting and distinct missing/stale record responses. validation.py, challenges.py, club_content.py, admin.js |
| 6–7 | Event year and range checks, past-event notice, escaped announcement paragraphs, emphasis and HTTPS links. club_content.py, admin-content.js |
| 8–9 | Toolchain availability, editor selection/status, unsaved-edit handling and unpublish confirmation with submission count. server.py, app.js, admin.js, admin-session.js |
| A | Case-by-case reference validation, timings, output differences, duplicate detection and logged publish override. server.py, portal.py, admin.js |
| B | Duplicate, archive, trash, restore, title-confirmed deletion, filters and schedule queue. portal.py, admin-reports.js, admin-content.js, admin.js |
| C | Markdown preview and student rendering. markdown.js, app.js, events.js, index.html, events.html, club_content.py |
| D | Submission storage, per-challenge statistics, verdict/language breakdowns, similarity flags, code viewer and CSV. portal.py, server.py, admin-reports.js |
| E–F | Event registration, deadline/capacity checks, registrant export, image uploads and database-backed poster routes. event_admin.py, events.js, events.css, club_content.py, server.py, portal.py |
| G | Editable roster and archive, preserving original entries and event links. migrate_roster.py, legacy-team.json, legacy-events.json, team.js, events.js, admin-content.js |
| H–J | Activity, backup, default dashboard, responsive tabs, labels, theme choice and keyboard controls. admin_security.py, portal.py, admin.html, admin.css, admin-session.js, admin-reports.js |
| Verification | tests/test_admin.py, tests/test_portal.py, tests/test_judge.py, tests/smoke.cjs |

## Assumptions and known limitations

- Registration and student submissions are public actions. Admin mutations require an authenticated session, an allowed origin and a session CSRF token. The login request establishes the session.
- Restoring a record returns it to draft. Historical entries with unpublished dates retain their original date descriptions.
- Participant counts identify browser cookies. Similarity flags identify matching normalized submissions and require human review.
- Announcement formatting supports paragraphs, emphasis and HTTPS links. The challenge and event renderer also supports lists, headings and code blocks.
- Database backups contain registration and submission data. Uploaded image files are stored separately.
- Linux filesystem/network isolation must be tested on the intended Linux judge host. The macOS fallback is for trusted local code only.
