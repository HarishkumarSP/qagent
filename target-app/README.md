# School Onboarding: QAgent demo target app

A small app for QAgent to explore and test. It has no dependencies: you only need Node 18+.

```bash
node server.js                      # http://localhost:4000, backend bug ON, UI normal
BREAK_UI=1 node server.js           # renames "Create school" → "Save school" (selector break)
BUG_DUPLICATES=0 node server.js     # fixed build: duplicates reported, valid rows imported
```
On PowerShell, set a flag with `$env:BREAK_UI=1; node server.js`.

## Test accounts (test data only)
| Role | Email | Password |
|---|---|---|
| Admin | admin@school.test | Admin@123 |
| Teacher (non-admin) | teacher@school.test | Teacher@123 |

## Journey the agent must discover
Sign in → Dashboard → Schools → Add school → (created) school page → Upload students

## Planted defects
| Defect | Trigger | What the agent should see | Expected classification |
|---|---|---|---|
| Backend: duplicate student IDs crash the import | `fixtures/duplicate_ids.csv` | UI shows "Internal Server Error"; `POST /api/schools/:id/students` → 500; `logs/app.log` has `level:error` + `UNIQUE constraint failed` stack trace with the same `correlationId` | **Backend defect** → Jira |
| Script: button renamed | restart with `BREAK_UI=1` | `getByRole('button',{name:'Create school'})` not found, but the form works with "Save school" | **Script issue** → self-heal |
| Not implemented: R9 PDF export | — | No such screen anywhere | Requirement **"not found"** |

## API (seen by the Explorer)
| Method | Path | Notes |
|---|---|---|
| POST | /api/login | `{email,password}` → sets `sid` cookie; 401 on bad credentials |
| GET | /api/schools | list |
| POST | /api/schools | 201 · 400 `{errors:{field:msg}}` · 409 duplicate name · 403 non-admin |
| GET | /api/schools/:id | school + students |
| POST | /api/schools/:id/students | `{filename,size,csv}` → 200 `{imported,duplicates,invalid}` · 400 missing columns · 415 not .csv · 413 > 1 MB · **500 duplicates (bug)** |
| POST | /api/reset | restores seed data (test-data reset hook) |
| GET | /health | shows which bug flags are on |

Every response carries `x-correlation-id`. Send your own in the request header to trace it. Each request is logged as one JSON line in `logs/app.log`.

## Fixtures (`fixtures/`)
`valid_students.csv` (S1) · `missing_columns.csv` (S3) · `duplicate_ids.csv` (S4) · `not_a_csv.txt` and `too_large.csv` (S5)
