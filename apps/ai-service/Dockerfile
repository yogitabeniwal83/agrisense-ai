FROM python:3.12-slim
WORKDIR /service
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
ARG DISEASE_INSTALL_TORCH=false
COPY requirements-inference.txt .
RUN if [ "$DISEASE_INSTALL_TORCH" = "true" ]; then pip install --no-cache-dir -r requirements-inference.txt; fi
COPY app ./app
COPY training ./training
COPY tests ./tests
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
