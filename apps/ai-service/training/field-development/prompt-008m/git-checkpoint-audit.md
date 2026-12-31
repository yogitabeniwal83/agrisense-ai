# Prompt 008M Git checkpoint audit

No files were staged, committed, pushed, reset, stashed, or discarded.

- Classified entries: 171
- Modified tracked entries: 22
- Untracked files (expanded): 149

## Classification summary

- AI-service code: 15
- Application source code: 24
- Database/schema/migrations: 4
- Documentation: 4
- Generated evidence: 54
- Repository configuration: 2
- Safe example configuration: 1
- Tests: 18
- Training and evaluation scripts: 49

## Recommended action summary

- REVIEW_REQUIRED: 56
- TRACKED: 115

Real .env files, private images, downloaded datasets, model weights,
training runs, caches, and credentials are NEVER_COMMIT even when Git
ignore rules already protect them.

The detailed per-path classification is in git-checkpoint-audit.json.
