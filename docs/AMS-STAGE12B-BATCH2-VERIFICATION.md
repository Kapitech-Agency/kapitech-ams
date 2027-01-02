# Stage 12B Batch 2 — verification
Isolated candidate, synthetic PostgreSQL records only; no deployment or real user data.

- Shared shell stays mounted with protected content held until fresh authorization; no main/sidebar remount observed across 18 module entry routes (9 modules in dark 1440px and light 1280px). Root/main widths matched their available viewport in all 18 checks.
- Finance Overview used one primary MAIN vertical scroller (scroll height 1360, viewport 1000). Shared 8px neutral scrollbar.
- Overview portfolio disclosure: empty Projects in Progress 160px → 160px; Upcoming Deadlines grew 161px → 320px, both card bottoms aligned at 1105.78px. Populated Projects in Progress 285.5px → 286px; no shrink.
- IDR/USD visible as individual one-line 78px dropdown options. Availability filter All Availability → Partial maintained 146px width. Neutral selected states and period calendar spacing, soft selection, compact actions; actual availability uses recorded schedules, assignments and approved absence (unknown stays unknown).
- Actual populated Sales Inquiry Analysis source disclosure tested closed by default, opened through labeled control. Shared source note disclosure preserves primary metrics.
- Sidebar collapse/expand, drawer entry and exit, reduced-motion CSS; neutral dark notification shadow verified rgba(0,0,0,.22). Badge categories/severity/assignment and yellow active CMS star; compact right-side actions and shared avatar group in project/task tables. Avatar group uses authorized real assignee identity with initials fallback where a persisted profile photo is unavailable; task records currently have one canonical assignee, not fabricated additional people.
- General regression: 1,190 passed, 0 failed, 59 optional tests skipped. Lint/typecheck, docs check, production build passed. Browser script scripts/stage12b-ui-browser.py exited 0, including actual synthetic populated analytics and portfolio cases.
- Remaining: exhaustive worksheet and narrow viewport audit and complete role/lifecycle verification belongs to Batch 7; real-time synchronization Batch 6. This is scoped evidence, not production approval or international-standard certification.
