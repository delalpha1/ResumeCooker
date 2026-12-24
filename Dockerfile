FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium fonts-noto-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY server.js pdf.js mail.js ./
COPY public ./public
# Pages sent to Chromium have scripts turned off, so it runs without its own sandbox inside the container.
ENV HOST=0.0.0.0 DB_PATH=/data/resumes.db CHROME_PATH=/usr/bin/chromium CHROME_NO_SANDBOX=1 COOKIE_SECURE=1 TRUST_PROXY=1
CMD ["node", "server.js"]
