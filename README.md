# Redirect Map Checker

A small, dependency-free browser tool for auditing an HTTP redirect map before a website migration or URL cleanup. It does not install or modify redirects.

## Features
- Paste or import CSV files (up to 2,000 mappings).
- Flag invalid URLs, unsupported status codes, duplicate and conflicting sources.
- Identify self redirects, cycles, paths leading to a cycle, and redirect chains.
- Flag external destinations and URL fragments for manual review.
- Export a structured JSON report.
- All analysis runs locally; no external services, sign-ins or analytics.

## Run
This is a static ES-module application. From the project directory, run:

```sh
python3 -m http.server 8000
```

Open http://localhost:8000 and choose **Load sample** or paste your own CSV.

```csv
source,destination,status
/old-article,/new-article,301
/legacy,/shop,301
/shop,/store,301
```

The first two columns are required; the entire status column is optional and defaults to 301. Root-relative paths refer to the site origin you enter. Absolute HTTP(S) URLs are also supported. Query strings remain distinct; fragments are ignored for matching. Output rows are numbered by logical CSV records, not physical newlines inside quoted fields.

## Tests
With Node.js 20 or later:

```sh
node --test validator.test.mjs
```

The validator is intentionally independent of the DOM, so its parsing and graph logic can be tested without a web server.

## Limits
This is a static map audit, not a live HTTP crawler. It does not verify server rules, actual response status codes, regex redirects, wildcard rules, destination availability, or search-engine rankings. Review findings and test the real site separately before deploying redirects. Source URLs must be absolute HTTP(S) or root-relative paths, and the tool does not follow any URL.

## Project notes
A practical, AI-assisted software engineering portfolio project by Mohib Ullah Bhutta. The code demonstrates CSV parsing, input validation and directed-graph analysis, while keeping data local.
