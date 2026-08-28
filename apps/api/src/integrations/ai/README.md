# AI service boundary

The NestJS API will call the independent FastAPI service over HTTP. Business workflows remain
in NestJS; disease prediction, yield and price prediction, embeddings, RAG, and other inference
workloads belong to FastAPI.
