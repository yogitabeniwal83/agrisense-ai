# AgriSense AI Service

Independent FastAPI service for future machine-learning inference, computer vision, prediction,
embeddings, RAG, and AI-specific processing. Business APIs remain in the NestJS application.

## Local development

```bash
python -m venv .venv
.venv/Scripts/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
pytest
```
