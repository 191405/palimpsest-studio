# PALIMPSEST Continuity Studio

Zero-dependency Node 24 server-rendered Multi-Page Application backed by `node:sqlite` (WAL + FTS5).

## Quick start

```powershell
cd palimpsest-mpa
node server.js
```

Open `http://127.0.0.1:3000` to create your Owner account on first launch.

## Multi-User Cloud AI Pool (Automatic Failover)

Set one or more cloud API keys on the server (never exposed to the browser). When multiple keys are set, PALIMPSEST automatically fails over across providers on HTTP `429` or `5xx` responses so multi-user workspaces keep running continuously:

```powershell
$env:GROQ_API_KEY = "gsk_..."          # Meta Llama via GroqCloud (default: llama-3.3-70b-versatile)
$env:GEMINI_API_KEY = "AIza..."        # Google Gemini API (default: gemini-3.8-flash)
$env:CEREBRAS_API_KEY = "csk-..."      # Meta Llama via Cerebras (default: llama3.1-8b)
$env:OPENROUTER_API_KEY = "sk-or-..."  # OpenRouter (default: meta-llama/llama-3.3-70b-instruct:free)
$env:LOCAL_LLAMA_MODEL = "llama3.2"    # Optional Local Llama at http://127.0.0.1:11434
node server.js
```

Or connect any custom OpenAI-compatible endpoint via `PALIMPSEST_LLM_API_KEY`, `PALIMPSEST_LLM_URL`, and `PALIMPSEST_LLM_MODEL`.

## Tests & database reset

```powershell
node --test test/mpa.test.js   # Runs in-memory SQLite + HTTP integration tests
node server.js --reset-only    # Resets data/palimpsest.sqlite to a clean state
```
