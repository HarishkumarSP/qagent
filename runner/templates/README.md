# Generated tests

Plain Playwright tests. They run without QAgent and without AI.

```bash
npm install
npx playwright install chromium
```

macOS / Linux:
```bash
BASE_URL=http://localhost:4000 LOGIN_URL=http://localhost:4000/login TEST_USER=you@example.test TEST_PASSWORD=... npx playwright test
```

PowerShell:
```powershell
$env:BASE_URL='http://localhost:4000'; $env:LOGIN_URL='http://localhost:4000/login'; $env:TEST_USER='you@example.test'; $env:TEST_PASSWORD='...'; npx playwright test
```

A public site without a login needs only `BASE_URL`: leave `LOGIN_URL`, `TEST_USER` and `TEST_PASSWORD` unset.

Optional: `TEST_SECOND_USER` and `TEST_SECOND_PASSWORD`, an account with fewer rights. Without them the access tests are skipped.

- `pages/`: page objects (locators and actions)
- `tests/ui/`, `tests/api/`: one file per scenario
- `data/`: test data
- `npx playwright show-report` opens the HTML report
