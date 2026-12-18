FROM node:24-alpine

WORKDIR /app

# Install dependencies first for a cached layer (lockfile is present).
COPY package.json package-lock.json ./
RUN npm install --legacy-peer-deps --no-audit --no-fund

# Copy source and build the static bundle (vite build -> dist/).
COPY . .
RUN npm run build

ENV NODE_ENV=production \
    PORT=3000

EXPOSE 3000

CMD ["npx", "tsx", "server.ts"]
