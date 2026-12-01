FROM python:3.12-slim
WORKDIR /app
COPY . .
ENV PYTHONUNBUFFERED=1
# Hosts such as Railway put the visitor's real address in X-Real-IP (and overwrite any copy the visitor sends)
ENV ONESTOP_BEHIND_PROXY=1
CMD ["python3", "onestop_server.py"]
