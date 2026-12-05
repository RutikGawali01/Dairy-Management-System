---
description: Git workflow rule to verify, commit, and push changes automatically after task completion.
---

# Workspace Git Workflow

- **Always verify, commit, and push after completing code changes:**
  1. Run TypeScript verification (`tsc --noEmit`) in `backend/` and/or `frontend/` for any modified package before committing.
  2. Never commit `.env` files, credentials, or unrelated scratch files. Stage only the task-relevant changes.
  3. Commit with a clear, concise message summarizing the change.
  4. Sync with remote (`git pull origin main --no-rebase --no-edit`) and push (`git push origin main`).
  5. If verification fails or a pull conflict occurs, stop and report the issue instead of pushing broken code.

