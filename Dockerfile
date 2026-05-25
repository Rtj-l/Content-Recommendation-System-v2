FROM python:3.9-slim

WORKDIR /app

COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

# Copy the entire project
COPY . .

# Expose the port
EXPOSE 7860

# Run the backend from the project root
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "7860"]
